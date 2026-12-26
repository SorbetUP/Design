import { describe, expect, test } from 'bun:test'

import { editedLabel, listProjects } from '@/app/projects/listing'
import type { Project } from '@/app/projects/types'

function project(name: string, updatedAt: number): Project {
  return { id: name, name, device: 'web', createdAt: updatedAt, updatedAt }
}

const messages = {
  editedNow: 'Edited just now',
  edited: ({ time }: { time: string }) => `Edited ${time}`
}

describe('project listing', () => {
  const projects = [project('Beta', 2), project('Alpha', 1), project('Gamma', 3)]

  test('searches by name and sorts by last edit or name', () => {
    expect(listProjects(projects, '', 'recent').map((entry) => entry.name)).toEqual([
      'Gamma',
      'Beta',
      'Alpha'
    ])
    expect(listProjects(projects, '', 'name')[0]?.name).toBe('Alpha')
    expect(listProjects(projects, ' MM ', 'recent').map((entry) => entry.name)).toEqual(['Gamma'])
  })

  test('describes the last edit relative to now', () => {
    const now = 10 * 86_400_000
    expect(editedLabel(now - 5_000, 'en', messages, now)).toBe('Edited just now')
    expect(editedLabel(now - 2 * 3_600_000, 'en', messages, now)).toBe('Edited 2 hours ago')
    expect(editedLabel(now - 86_400_000, 'en', messages, now)).toBe('Edited yesterday')
  })
})
