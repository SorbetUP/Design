import { describe, expect, test } from 'bun:test'

import { createProjectSession, type ProjectSessionIO } from '@/app/projects/session'

function fakeEditor(saved: Record<string, string> = {}) {
  const state = { content: '', version: 0 }
  const writes: [string, string][] = []
  const gates = new Map<string, Promise<void>>()
  const io: ProjectSessionIO<string> = {
    async read(id) {
      await gates.get(id)
      return saved[id] ?? null
    },
    async apply(id, document) {
      state.content = document ?? `new ${id}`
      state.version++
    },
    version: () => state.version,
    async write(id) {
      writes.push([id, state.content])
    }
  }
  return {
    io,
    state,
    writes,
    edit(content: string) {
      state.content = content
      state.version++
    },
    holdRead(id: string) {
      const gate = Promise.withResolvers<undefined>()
      gates.set(id, gate.promise)
      return () => gate.resolve(undefined)
    }
  }
}

describe('project session', () => {
  test('writes a new project once, then only after changes', async () => {
    const editor = fakeEditor()
    const session = createProjectSession(editor.io)

    await session.open('a')
    await session.save()
    await session.save()
    expect(editor.writes).toEqual([['a', 'new a']])

    editor.edit('drawing')
    await session.save()
    expect(editor.writes.at(-1)).toEqual(['a', 'drawing'])
  })

  test('does not rewrite a project that was only opened', async () => {
    const editor = fakeEditor({ a: 'saved' })
    const session = createProjectSession(editor.io)

    await session.open('a')
    await session.save()

    expect(editor.writes).toEqual([])
  })

  test('never saves the previous content under a project still loading', async () => {
    const editor = fakeEditor({ a: 'first', b: 'second' })
    const session = createProjectSession(editor.io)
    await session.open('a')
    const release = editor.holdRead('b')

    const loading = session.open('b')
    editor.edit('typed while loading')
    await session.save()
    release()
    await loading

    expect(editor.writes).toEqual([])
    expect(editor.state.content).toBe('second')
  })

  test('a slower earlier load cannot replace a newer one', async () => {
    const editor = fakeEditor({ a: 'first', b: 'second' })
    const session = createProjectSession(editor.io)
    const release = editor.holdRead('a')

    const first = session.open('a')
    const second = session.open('b')
    release()

    expect(await first).toBe(false)
    expect(await second).toBe(true)
    expect(editor.state.content).toBe('second')
  })

  test('retries a failed write on the next save', async () => {
    const editor = fakeEditor()
    let fail = true
    const write = editor.io.write
    editor.io.write = async (id) => {
      if (fail) throw new Error('storage full')
      await write(id)
    }
    const session = createProjectSession(editor.io)
    await session.open('a')

    await expect(session.save()).rejects.toThrow('storage full')
    fail = false
    await session.save()

    expect(editor.writes).toEqual([['a', 'new a']])
  })
})
