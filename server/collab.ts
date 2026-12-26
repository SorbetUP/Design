import { mkdir, readFile, writeFile } from 'node:fs/promises'
import type { IncomingMessage, Server } from 'node:http'
import { dirname, join } from 'node:path'
import type { Duplex } from 'node:stream'

import { type RawData, WebSocket, WebSocketServer } from 'ws'

import { type AccessPolicy, isAllowedRequest } from './access'
import { isRecord } from './json'

const MAX_ROOM_HISTORY = 5_000

interface CollabOptions {
  dataDirectory: string
  access: AccessPolicy
}

function decodeMessage(message: RawData): string {
  if (Buffer.isBuffer(message)) return message.toString('utf8')
  const bytes = Array.isArray(message) ? Buffer.concat(message) : Buffer.from(message)
  return bytes.toString('utf8')
}

function rejectUpgrade(socket: Duplex): void {
  socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
  socket.destroy()
}

export function attachCollaboration(server: Server, options: CollabOptions): () => void {
  const { dataDirectory, access } = options
  const rooms = new Map<string, Set<WebSocket>>()
  const roomHistory = new Map<string, string[]>()
  const wss = new WebSocketServer({ noServer: true })

  function historyPath(id: string): string {
    const safeID = id.replace(/[^a-zA-Z0-9._-]/g, '_')
    return join(dataDirectory, 'rooms', `${safeID}.jsonl`)
  }

  async function loadHistory(id: string): Promise<string[]> {
    const cached = roomHistory.get(id)
    if (cached) return cached
    let messages: string[] = []
    try {
      const raw = await readFile(historyPath(id), 'utf8')
      messages = raw.split('\n').filter(Boolean).slice(-MAX_ROOM_HISTORY)
    } catch (error) {
      if (!isRecord(error) || error.code !== 'ENOENT') {
        console.error('Could not load collaboration history', error)
      }
    }
    // Another connection may have loaded the room while this one was reading.
    const current = roomHistory.get(id) ?? messages
    roomHistory.set(id, current)
    return current
  }

  async function persistMessage(id: string, raw: string): Promise<void> {
    const history = await loadHistory(id)
    history.push(raw)
    if (history.length > MAX_ROOM_HISTORY) history.splice(0, history.length - MAX_ROOM_HISTORY)
    await mkdir(dirname(historyPath(id)), { recursive: true })
    await writeFile(historyPath(id), `${history.join('\n')}\n`, 'utf8')
  }

  function relay(roomID: string, sender: WebSocket, raw: string): void {
    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch {
      // The browser transport validates messages; invalid frames are relayed nowhere.
      return
    }
    if (isRecord(parsed) && parsed.type === 'action' && parsed.namespace === 'yjs-update') {
      void persistMessage(roomID, raw).catch((error: unknown) => {
        console.error('Could not persist collaboration update', error)
      })
    }
    for (const peer of rooms.get(roomID) ?? []) {
      if (peer !== sender && peer.readyState === WebSocket.OPEN) peer.send(raw)
    }
  }

  function joinRoom(roomID: string, client: WebSocket): void {
    const room = rooms.get(roomID) ?? new Set<WebSocket>()
    room.add(client)
    rooms.set(roomID, room)
    void loadHistory(roomID).then((history) => {
      for (const message of history) {
        if (client.readyState === WebSocket.OPEN) client.send(message)
      }
      return undefined
    })
    client.on('message', (message) => relay(roomID, client, decodeMessage(message)))
    client.on('close', () => {
      room.delete(client)
      if (room.size === 0) rooms.delete(roomID)
    })
  }

  function upgrade(request: IncomingMessage, socket: Duplex, head: Buffer): void {
    if (!isAllowedRequest(access, request.headers.host, request.headers.origin)) {
      rejectUpgrade(socket)
      return
    }
    const url = new URL(request.url ?? '/', 'http://localhost')
    const roomID = url.searchParams.get('roomId')
    if (url.pathname !== '/collab' || !roomID) {
      socket.destroy()
      return
    }
    wss.handleUpgrade(request, socket, head, (client) => joinRoom(roomID, client))
  }

  server.on('upgrade', upgrade)

  return () => {
    for (const room of rooms.values()) for (const client of room) client.close()
    wss.close()
  }
}
