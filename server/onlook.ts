import { createServer } from 'node:http'
import { join } from 'node:path'

import { getRequestListener } from '@hono/node-server'
import { type Context, Hono } from 'hono'
import { cors } from 'hono/cors'

import { type AccessPolicy, isAllowedRequest } from './access'
import { attachCollaboration } from './collab'
import { createRemoteDataStore } from './data'
import { isRecord } from './json'
import { createWorkspaceStore } from './workspaces'

const port = Number(process.env.OPENPENCIL_SERVER_PORT ?? process.env.PORT ?? 8787)
// Loopback unless the operator explicitly opts into LAN access.
const host = process.env.OPENPENCIL_SERVER_HOST ?? '127.0.0.1'
const dataDirectory =
  process.env.OPENPENCIL_SERVER_DATA ?? join(process.cwd(), '.openpencil-server')
// Comma-separated list of the app origins allowed to call the server.
const allowedOrigins = (
  process.env.OPENPENCIL_SERVER_CORS_ORIGIN ?? 'http://127.0.0.1:1420,http://localhost:1420'
)
  .split(',')
  .map((origin) => origin.trim())
const access: AccessPolicy = { host, allowedOrigins }
/** Chats are stored for the single person using this server. */
const OWNER = 'local'

const data = createRemoteDataStore(dataDirectory)
const workspaces = createWorkspaceStore(dataDirectory)

const app = new Hono()

/** Report a rejected operation as a JSON error instead of an unhandled 500. */
async function attempt<T>(
  context: Context,
  fallback: string,
  action: () => Promise<T>,
  status: 400 | 404 = 400
) {
  try {
    return await action()
  } catch (error) {
    return context.json({ error: error instanceof Error ? error.message : fallback }, status)
  }
}

async function jsonBody(context: Context): Promise<unknown> {
  return context.req.json().catch(() => null)
}

app.use('*', async (context, next) => {
  if (!isAllowedRequest(access, context.req.header('host'), context.req.header('origin'))) {
    return context.json({ error: 'Origin not allowed' }, 403)
  }
  return next()
})
app.use('*', cors({ origin: allowedOrigins }))

app.get('/api/health', (context) =>
  context.json({
    ok: true,
    status: 'ok',
    service: 'openpencil-server',
    version: 2,
    capabilities: ['workspaces', 'chats', 'collaboration', 'comments', 'tokens']
  })
)

app.get('/api/workspaces/:id', async (context) => {
  try {
    const workspace = await workspaces.read(context.req.param('id'))
    return workspace
      ? context.json({ workspace })
      : context.json({ error: 'Workspace not found' }, 404)
  } catch {
    return context.json({ error: 'Workspace could not be read' }, 500)
  }
})
app.put('/api/workspaces/:id', async (context) => {
  const id = context.req.param('id')
  const body = await jsonBody(context)
  if (!isRecord(body) || !('workspace' in body)) {
    return context.json({ error: 'workspace is required' }, 400)
  }
  await workspaces.write(id, body.workspace)
  await data.audit(OWNER, 'workspace.save', id)
  return context.json({ ok: true, workspace: body.workspace })
})

app.get('/api/chats/:documentId', async (context) => {
  const value = await data.readChats(OWNER, context.req.param('documentId'))
  return context.json({
    conversations: Object.values(value.conversations),
    selected: value.selected
  })
})
app.post('/api/chats/reassign', async (context) => {
  const body = await jsonBody(context)
  if (!isRecord(body) || typeof body.from !== 'string' || typeof body.to !== 'string') {
    return context.json({ error: 'from and to document IDs are required' }, 400)
  }
  const name = typeof body.name === 'string' ? body.name : body.to
  await data.reassignChats(OWNER, body.from, body.to, name)
  return context.json({ ok: true })
})
app.put('/api/chats/:documentId/selected', async (context) => {
  const body = await jsonBody(context)
  if (!isRecord(body) || typeof body.conversationId !== 'string') {
    return context.json({ error: 'conversationId is required' }, 400)
  }
  const { conversationId } = body
  return attempt(
    context,
    'Selection failed',
    async () => {
      await data.selectChat(OWNER, context.req.param('documentId'), conversationId)
      return context.json({ ok: true })
    },
    404
  )
})
app.get('/api/chats/:documentId/:conversationId', async (context) => {
  const value = await data.readChats(OWNER, context.req.param('documentId'))
  const conversation = value.conversations[context.req.param('conversationId')]
  return conversation
    ? context.json({ conversation })
    : context.json({ error: 'Conversation not found' }, 404)
})
app.put('/api/chats/:documentId/:conversationId', async (context) => {
  const body = await jsonBody(context)
  const conversation = isRecord(body) && 'conversation' in body ? body.conversation : null
  if (!isRecord(conversation)) return context.json({ error: 'conversation is required' }, 400)
  return attempt(context, 'Chat save failed', async () => {
    await data.saveChat(
      OWNER,
      context.req.param('documentId'),
      context.req.param('conversationId'),
      conversation
    )
    return context.json({ ok: true })
  })
})
app.patch('/api/chats/:documentId/:conversationId', async (context) => {
  const body = await jsonBody(context)
  if (!isRecord(body) || typeof body.title !== 'string') {
    return context.json({ error: 'title is required' }, 400)
  }
  await data.renameChat(
    OWNER,
    context.req.param('documentId'),
    context.req.param('conversationId'),
    body.title
  )
  return context.json({ ok: true })
})
app.delete('/api/chats/:documentId/:conversationId', async (context) => {
  await data.removeChat(OWNER, context.req.param('documentId'), context.req.param('conversationId'))
  return context.json({ ok: true })
})

const server = createServer((request, response) => {
  void getRequestListener(app.fetch)(request, response)
})
const closeCollaboration = attachCollaboration(server, { dataDirectory, access })

server.listen(port, host, () => {
  console.debug(`OpenPencil server listening on http://${host}:${port}`)
})

function shutdown(): void {
  closeCollaboration()
  server.close()
}

process.once('SIGINT', shutdown)
process.once('SIGTERM', shutdown)
