import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { isAllowedRequest } from '#server/access'

import { repoPath } from '#tests/helpers/paths'

let base = ''
let directory = ''
let server: ReturnType<typeof Bun.spawn> | undefined

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer()
    probe.once('error', reject)
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address()
      const port = typeof address === 'object' && address ? address.port : 0
      probe.close(() => resolve(port))
    })
  })
}

const APP = 'http://localhost:1420'

async function call(path: string, method = 'GET', body?: unknown, origin?: string) {
  const headers = new Headers()
  if (origin) headers.set('Origin', origin)
  const init: RequestInit = { method, headers }
  if (body !== undefined) {
    headers.set('Content-Type', 'application/json')
    init.body = JSON.stringify(body)
  }
  return fetch(`${base}${path}`, init)
}

beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), 'openpencil-server-'))
  const port = await freePort()
  base = `http://127.0.0.1:${port}`
  server = Bun.spawn(['bun', repoPath('server/onlook.ts')], {
    env: {
      ...process.env,
      OPENPENCIL_SERVER_PORT: String(port),
      OPENPENCIL_SERVER_DATA: directory
    },
    stdout: 'ignore',
    stderr: 'ignore'
  })
  for (let attempt = 0; attempt < 200; attempt++) {
    if (await fetch(`${base}/api/health`).catch(() => null)) return
    await Bun.sleep(50)
  }
  throw new Error('Workspace server did not start')
}, 30_000)

afterAll(async () => {
  server?.kill()
  await rm(directory, { recursive: true, force: true })
})

type ConversationList = { conversations: unknown[] }

describe('workspace server access', () => {
  test('serves the app origins and local scripts without any account', async () => {
    for (const origin of [APP, 'http://127.0.0.1:1420', undefined]) {
      expect((await call('/api/workspaces/w', 'PUT', { workspace: {} }, origin)).status).toBe(200)
    }
    const response = await call('/api/health', 'GET', undefined, APP)
    expect(response.headers.get('access-control-allow-origin')).toBe(APP)
  })

  test('refuses other web pages, including simple cross-site writes', async () => {
    const foreign = 'https://attacker.example'
    expect((await call('/api/workspaces/w', 'GET', undefined, foreign)).status).toBe(403)
    const write = await fetch(`${base}/api/chats/reassign`, {
      method: 'POST',
      headers: { Origin: foreign, 'Content-Type': 'text/plain' },
      body: JSON.stringify({ from: 'a', to: 'b' })
    })
    expect(write.status).toBe(403)
  })

  test('refuses a rebound host name', () => {
    const policy = { host: '127.0.0.1', allowedOrigins: [APP] }
    expect(isAllowedRequest(policy, 'attacker.example:8787', undefined)).toBe(false)
    expect(isAllowedRequest(policy, '127.0.0.1:8787', undefined)).toBe(true)
  })

  test('keeps chat history', async () => {
    const saved = await call('/api/chats/d/c', 'PUT', { conversation: { id: 'c' } })
    expect(saved.status).toBe(200)
    const list = (await (await call('/api/chats/d')).json()) as ConversationList
    expect(list.conversations).toEqual([{ id: 'c' }])
  })

  test('never serves or overwrites old account files through a workspace id', async () => {
    const users = join(directory, 'users.json')
    await writeFile(users, '"untouched"')
    for (const id of ['users', 'Sessions', 'organizations', 'group-memberships']) {
      expect((await call(`/api/workspaces/${id}`)).status).toBe(404)
      await call(`/api/workspaces/${id}`, 'PUT', { workspace: { hijacked: true } })
    }
    expect(await readFile(users, 'utf8')).toBe('"untouched"')
  })
})
