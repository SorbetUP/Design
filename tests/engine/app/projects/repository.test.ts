import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, test } from 'bun:test'

import { closeProjectDatabase } from '@/app/projects/database'
import {
  createProject,
  deleteProject,
  duplicateProject,
  loadProjects,
  projects,
  readDocument,
  renameProject,
  resetProjectsForTests,
  writeDocument
} from '@/app/projects/repository'

beforeEach(async () => {
  await closeProjectDatabase()
  await new Promise((resolve) => {
    indexedDB.deleteDatabase('open-pencil-projects').onsuccess = resolve
  })
  resetProjectsForTests()
})

describe('project repository', () => {
  test('creates, renames and persists projects', async () => {
    const created = await createProject('  My   app ', 'mobile')
    await renameProject(created.id, 'Shop')
    resetProjectsForTests()
    await loadProjects()

    expect(projects.value).toEqual([expect.objectContaining({ name: 'Shop', device: 'mobile' })])
    expect(created.id).toStartWith('my-app-')
  })

  test('duplicates the document without sharing it', async () => {
    const source = await createProject('A')
    await writeDocument(source.id, new Uint8Array([1, 2, 3]), 'data:image/png;base64,AA==')

    const copy = await duplicateProject(source.id)
    await writeDocument(source.id, new Uint8Array([9]))

    expect(copy?.name).toBe('A copy')
    expect(copy?.thumbnail).toBe('data:image/png;base64,AA==')
    expect([...((await readDocument(copy?.id ?? '')) ?? [])]).toEqual([1, 2, 3])
  })

  test('a late save does not bring back a deleted project', async () => {
    const project = await createProject('A')
    await deleteProject(project.id)
    await writeDocument(project.id, new Uint8Array([1]))

    expect(projects.value).toEqual([])
  })
})
