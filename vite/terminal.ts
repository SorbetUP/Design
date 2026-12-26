import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import process from 'node:process'

import type { Plugin } from 'vite'

import { localAutomationToken } from './automation'

const TERMINAL_ROUTE = '/__openpencil_terminal'
const MAX_BODY_LENGTH = 32_768
const MAX_HISTORY = 240
const SESSION_RETENTION_MS = 5 * 60_000

type TerminalEvent =
  | { type: 'ready'; sessionId: string }
  | { type: 'output'; stream: 'stdout' | 'stderr'; data: string }
  | { type: 'close'; code: number | null; signal: string | null }
  | { type: 'error'; message: string }

type TerminalClient = {
  response: ServerResponse
}

type TerminalPayload = {
  command?: unknown
  interactive?: unknown
  data?: unknown
}

type TerminalSession = {
  id: string
  child: ChildProcessWithoutNullStreams
  history: string[]
  clients: Set<TerminalClient>
  closed: boolean
  stopping: boolean
  cleanupTimer?: ReturnType<typeof setTimeout>
}

function sendJSON(response: ServerResponse, status: number, body: unknown): void {
  response.statusCode = status
  response.setHeader('Content-Type', 'application/json; charset=utf-8')
  response.end(JSON.stringify(body))
}

function readBody(request: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let body = ''
    request.setEncoding('utf8')
    request.on('data', (chunk: string) => {
      body += chunk
      if (body.length > MAX_BODY_LENGTH) {
        reject(new Error('Terminal request is too large.'))
        request.destroy()
      }
    })
    request.on('end', () => resolve(body))
    request.on('error', reject)
  })
}

function parseJSON(body: string): TerminalPayload | null {
  try {
    const value: unknown = JSON.parse(body)
    return typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as TerminalPayload)
      : null
  } catch {
    return null
  }
}

function eventLine(event: TerminalEvent): string {
  return `data: ${JSON.stringify(event)}\n\n`
}

function isLoopbackAddress(address: string | undefined): boolean {
  if (!address) return false
  if (address === '::1' || address === '127.0.0.1') return true
  return address.startsWith('::ffff:127.0.0.1')
}

function terminateProcessTree(child: ChildProcessWithoutNullStreams): void {
  if (!child.pid) {
    try {
      child.kill('SIGTERM')
    } catch (error) {
      console.debug('Terminal process was already stopped.', error)
    }
    return
  }

  if (process.platform === 'win32') {
    const killer = spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], {
      stdio: 'ignore'
    })
    killer.on('error', () => {
      try {
        child.kill('SIGTERM')
      } catch (error) {
        console.debug('Terminal process was already stopped.', error)
      }
    })
    return
  }

  try {
    process.kill(-child.pid, 'SIGTERM')
  } catch (error) {
    const code = error instanceof Error && 'code' in error ? error.code : undefined
    if (code !== 'ESRCH') {
      try {
        child.kill('SIGTERM')
      } catch (error) {
        console.debug('Terminal process was already stopped.', error)
      }
    }
  }
}

function shellInvocation(command: string, interactive: boolean): { shell: string; args: string[] } {
  if (process.platform === 'win32') {
    return {
      shell: process.env.ComSpec ?? 'cmd.exe',
      args: interactive ? ['/q'] : ['/d', '/s', '/c', command]
    }
  }
  return { shell: process.env.SHELL ?? '/bin/sh', args: interactive ? ['-i'] : ['-lc', command] }
}

export function openPencilTerminalPlugin(
  command: string,
  authToken = localAutomationToken(command)
): Plugin {
  const sessions = new Map<string, TerminalSession>()

  function isAuthorized(request: IncomingMessage): boolean {
    return (
      isLoopbackAddress(request.socket.remoteAddress) &&
      Boolean(authToken) &&
      request.headers.authorization === `Bearer ${authToken}`
    )
  }

  function broadcast(session: TerminalSession, event: TerminalEvent): void {
    const line = eventLine(event)
    session.history.push(line)
    if (session.history.length > MAX_HISTORY) session.history.shift()
    for (const client of session.clients) {
      try {
        client.response.write(line)
      } catch {
        session.clients.delete(client)
      }
    }
  }

  function scheduleSessionCleanup(session: TerminalSession): void {
    if (session.cleanupTimer) clearTimeout(session.cleanupTimer)
    session.cleanupTimer = setTimeout(() => {
      if (sessions.get(session.id) === session) closeSession(session)
    }, SESSION_RETENTION_MS)
  }

  function closeSession(session: TerminalSession): void {
    if (!session.closed && !session.stopping) {
      session.stopping = true
      terminateProcessTree(session.child)
    }
    for (const client of session.clients) {
      client.response.end()
    }
    session.clients.clear()
    sessions.delete(session.id)
    if (session.cleanupTimer) clearTimeout(session.cleanupTimer)
  }

  function createSession(commandText: string, interactive: boolean): TerminalSession {
    const { shell, args } = shellInvocation(commandText, interactive)
    const child = spawn(shell, args, {
      cwd: process.cwd(),
      env: process.env,
      detached: process.platform !== 'win32',
      stdio: 'pipe'
    })
    const session: TerminalSession = {
      id: randomUUID(),
      child,
      history: [],
      clients: new Set(),
      closed: false,
      stopping: false
    }
    sessions.set(session.id, session)
    child.stdout.on('data', (data: Buffer) => {
      broadcast(session, { type: 'output', stream: 'stdout', data: data.toString() })
    })
    child.stderr.on('data', (data: Buffer) => {
      broadcast(session, { type: 'output', stream: 'stderr', data: data.toString() })
    })
    child.on('error', (error) => {
      broadcast(session, { type: 'error', message: error.message })
    })
    child.on('close', (code, signal) => {
      session.closed = true
      session.stopping = false
      broadcast(session, { type: 'close', code, signal })
      for (const client of session.clients) client.response.end()
      session.clients.clear()
      if (sessions.get(session.id) === session) scheduleSessionCleanup(session)
    })
    scheduleSessionCleanup(session)
    return session
  }

  return {
    name: 'open-pencil-terminal',
    configureServer(server) {
      // This endpoint intentionally keeps the four terminal lifecycle operations together.
      // oxlint-disable-next-line eslint(complexity)
      server.middlewares.use(TERMINAL_ROUTE, async (request, response, next) => {
        if (!authToken || !isAuthorized(request)) {
          sendJSON(response, 401, { error: 'Unauthorized' })
          return
        }

        const rawPath = (request.url ?? '/').split('?')[0]
        const path = rawPath.startsWith(TERMINAL_ROUTE)
          ? rawPath.slice(TERMINAL_ROUTE.length) || '/'
          : rawPath
        const url = new URL(request.url ?? '/', 'http://open-pencil.local')
        const sessionId = url.searchParams.get('id')

        try {
          if (request.method === 'POST' && path === '/start') {
            const payload = parseJSON(await readBody(request))
            const interactive = payload?.interactive !== false
            const commandText = typeof payload?.command === 'string' ? payload.command.trim() : ''
            if (!interactive && !commandText) {
              sendJSON(response, 400, { error: 'A command is required.' })
              return
            }
            const session = createSession(commandText, interactive)
            sendJSON(response, 201, { sessionId: session.id })
            return
          }

          if (!sessionId || !sessions.has(sessionId)) {
            sendJSON(response, 404, { error: 'Terminal session not found.' })
            return
          }
          const session = sessions.get(sessionId) as TerminalSession

          if (request.method === 'GET' && path === '/stream') {
            response.statusCode = 200
            response.setHeader('Content-Type', 'text/event-stream; charset=utf-8')
            response.setHeader('Cache-Control', 'no-cache, no-transform')
            response.setHeader('Connection', 'keep-alive')
            response.write(`: connected\n\n`)
            for (const line of session.history) response.write(line)
            if (session.closed) {
              response.end()
              return
            }
            if (session.cleanupTimer) {
              clearTimeout(session.cleanupTimer)
              session.cleanupTimer = undefined
            }
            const client = { response }
            session.clients.add(client)
            request.on('close', () => {
              session.clients.delete(client)
              if (
                session.clients.size === 0 &&
                !session.closed &&
                !session.stopping &&
                sessions.get(session.id) === session
              ) {
                scheduleSessionCleanup(session)
              }
            })
            return
          }

          if (request.method === 'POST' && path === '/input') {
            const payload = parseJSON(await readBody(request))
            const data = typeof payload?.data === 'string' ? payload.data : ''
            if (!session.closed && !session.stopping && data) session.child.stdin.write(data)
            sendJSON(response, 204, {})
            return
          }

          if (request.method === 'POST' && path === '/stop') {
            closeSession(session)
            sendJSON(response, 204, {})
            return
          }

          next()
        } catch (error) {
          sendJSON(response, 500, { error: error instanceof Error ? error.message : String(error) })
        }
      })
    },
    async buildEnd() {
      for (const session of sessions.values()) closeSession(session)
      sessions.clear()
    }
  }
}
