import { createHash, randomBytes } from 'node:crypto'
import { appendFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

export type RemoteDataStore = ReturnType<typeof createRemoteDataStore>

const MAX_PAYLOAD_BYTES = 20 * 1024 * 1024

function hash(value: string): string {
  return createHash('sha256').update(value).digest('hex')
}

function chatFile(root: string, principal: string, documentId: string): string {
  return join(root, 'accounts', hash(principal), 'chats', `${hash(documentId)}.json`)
}

function chatsFile(root: string, principal: string, documentId: string): string {
  return chatFile(root, principal, documentId)
}

function jsonSize(value: unknown): number {
  return Buffer.byteLength(JSON.stringify(value), 'utf8')
}

async function readJSON(path: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(path, 'utf8'))
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return null
    throw error
  }
}

async function writeJSON(path: string, value: unknown): Promise<void> {
  if (jsonSize(value) > MAX_PAYLOAD_BYTES) throw new Error('Payload exceeds the server limit')
  const temporary = `${path}.tmp-${randomBytes(8).toString('hex')}`
  await mkdir(dirname(path), { recursive: true })
  await writeFile(temporary, JSON.stringify(value, null, 2), 'utf8')
  await rename(temporary, path)
}

async function audit(root: string, actor: string, action: string, resource: string): Promise<void> {
  await mkdir(root, { recursive: true })
  await appendFile(
    join(root, 'audit.log'),
    `${JSON.stringify({ at: new Date().toISOString(), actor, action, resource })}\n`,
    'utf8'
  )
}

type JSONRecord = { [key: string]: unknown }

function record(value: unknown): JSONRecord | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value))
    : null
}

export function createRemoteDataStore(root: string) {
  async function auditEvent(actor: string, action: string, resource: string): Promise<void> {
    await audit(root, actor, action, resource)
  }

  type ChatDocument = { conversations: JSONRecord; selected: string | null }

  async function readChats(principal: string, documentId: string): Promise<ChatDocument> {
    const value = record(await readJSON(chatsFile(root, principal, documentId)))
    const conversations = record(value?.conversations) ?? {}
    return { conversations, selected: typeof value?.selected === 'string' ? value.selected : null }
  }

  async function saveChat(
    principal: string,
    documentId: string,
    conversationId: string,
    conversation: unknown
  ): Promise<void> {
    const current = await readChats(principal, documentId)
    current.conversations[conversationId] = conversation
    await writeJSON(chatsFile(root, principal, documentId), current)
    await audit(root, principal, 'chat.save', `${documentId}/${conversationId}`)
  }

  async function renameChat(
    principal: string,
    documentId: string,
    conversationId: string,
    title: string
  ): Promise<void> {
    const current = await readChats(principal, documentId)
    const conversation = record(current.conversations[conversationId])
    if (!conversation) return
    current.conversations[conversationId] = { ...conversation, title, titleSource: 'manual' }
    await writeJSON(chatsFile(root, principal, documentId), current)
    await audit(root, principal, 'chat.rename', `${documentId}/${conversationId}`)
  }

  async function removeChat(
    principal: string,
    documentId: string,
    conversationId: string
  ): Promise<void> {
    const current = await readChats(principal, documentId)
    const { [conversationId]: _removed, ...conversations } = current.conversations
    current.conversations = conversations
    if (current.selected === conversationId) current.selected = null
    await writeJSON(chatsFile(root, principal, documentId), current)
    await audit(root, principal, 'chat.remove', `${documentId}/${conversationId}`)
  }

  async function selectChat(
    principal: string,
    documentId: string,
    conversationId: string
  ): Promise<void> {
    const current = await readChats(principal, documentId)
    if (!current.conversations[conversationId]) throw new Error('Conversation not found')
    current.selected = conversationId
    await writeJSON(chatsFile(root, principal, documentId), current)
  }

  async function reassignChats(
    principal: string,
    fromDocumentId: string,
    toDocumentId: string,
    documentName: string
  ): Promise<void> {
    if (fromDocumentId === toDocumentId) return
    const source = await readChats(principal, fromDocumentId)
    const target = await readChats(principal, toDocumentId)
    for (const [id, value] of Object.entries(source.conversations)) {
      const conversation = record(value)
      target.conversations[id] = conversation
        ? { ...conversation, documentId: toDocumentId, documentName }
        : value
    }
    if (source.selected) target.selected = source.selected
    await writeJSON(chatsFile(root, principal, toDocumentId), target)
    await writeJSON(chatsFile(root, principal, fromDocumentId), {
      conversations: {},
      selected: null
    })
    await audit(root, principal, 'chat.reassign', `${fromDocumentId}->${toDocumentId}`)
  }

  return {
    audit: auditEvent,
    readChats,
    saveChat,
    renameChat,
    removeChat,
    selectChat,
    reassignChats
  }
}
