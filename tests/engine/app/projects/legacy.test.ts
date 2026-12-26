import { afterEach, describe, expect, test } from 'bun:test'

import { readLegacyDocument, readLegacyProjects } from '@/app/projects/legacy'

const CATALOG = 'open-pencil:workspace-projects'
const DOCUMENT = 'open-pencil:project-document:'

function entry(id: string, updatedAt: number) {
  return { id, name: id, type: 'App only', updatedAt }
}

const entries = new Map<string, string>()
const storage = {
  get length() {
    return entries.size
  },
  key: (index: number) => [...entries.keys()][index] ?? null,
  getItem: (key: string) => entries.get(key) ?? null
}

afterEach(() => entries.clear())

describe('projects saved by earlier versions', () => {
  test('merges every former account catalog and keeps the newest copy', () => {
    entries.set(CATALOG, JSON.stringify([entry('mine', 1)]))
    entries.set(
      `${CATALOG}:server%3Aalice`,
      JSON.stringify([entry('mine', 5), entry('shared', 3), entry('launch-campaign', 9)])
    )

    expect(
      readLegacyProjects(Date.now(), storage).map((project) => [project.id, project.updatedAt])
    ).toEqual([
      ['mine', 5],
      ['shared', 3]
    ])
  })

  test('keeps a sample project the user worked on and finds its fullest document', () => {
    entries.set(CATALOG, JSON.stringify([entry('launch-campaign', 2)]))
    entries.set(`${DOCUMENT}local:launch-campaign`, '{"v":1}')
    entries.set(`${DOCUMENT}alice:launch-campaign`, '{"v":1,"more":true}')

    expect(readLegacyProjects(Date.now(), storage)).toHaveLength(1)
    expect(readLegacyDocument('launch-campaign', storage)).toEqual({ v: 1, more: true })
    expect(readLegacyDocument('campaign', storage)).toBeNull()
  })
})
