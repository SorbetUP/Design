import { isRecord } from '@/app/http/json'
import { IS_BROWSER } from '@/constants'

import type { Project } from './types'

/* oxlint-disable open-pencil/no-direct-storage-access -- reads the pre-IndexedDB project storage. */

const CATALOG_KEY = 'open-pencil:workspace-projects'
const DOCUMENT_PREFIX = 'open-pencil:project-document:'
/** Sample entries that shipped with the app; kept only if the user actually worked on them. */
const SAMPLE_IDS = new Set(['website-redesign', 'mobile-dashboard', 'launch-campaign'])

type LegacyStorage = Pick<Storage, 'length' | 'key' | 'getItem'>

function browserStorage(): LegacyStorage | null {
  return IS_BROWSER ? window.localStorage : null
}

function storageKeys(storage: LegacyStorage): string[] {
  return Array.from({ length: storage.length }, (_, index) => storage.key(index) ?? '')
}

/** The saved single-page document of an old project, from any former account scope. */
export function readLegacyDocument(projectId: string, storage = browserStorage()): unknown {
  if (!storage) return null
  const id = encodeURIComponent(projectId)
  const candidates = storageKeys(storage)
    .filter((key) => key.startsWith(DOCUMENT_PREFIX))
    .filter((key) => key === `${DOCUMENT_PREFIX}${id}` || key.endsWith(`:${id}`))
    .map((key) => storage.getItem(key) ?? '')
    // The fullest copy is the one worth keeping when several accounts held the project.
    .sort((a, b) => b.length - a.length)
  if (!candidates[0]) return null
  try {
    return JSON.parse(candidates[0]) as unknown
  } catch {
    console.warn(`[Projects] The old document of ${projectId} is unreadable.`)
    return null
  }
}

function legacyProject(value: unknown, now: number, storage: LegacyStorage): Project | null {
  if (!isRecord(value) || typeof value.id !== 'string' || typeof value.name !== 'string')
    return null
  const thumbnail = typeof value.coverImage === 'string' ? value.coverImage : undefined
  if (SAMPLE_IDS.has(value.id) && !thumbnail && readLegacyDocument(value.id, storage) === null)
    return null
  const updatedAt = typeof value.updatedAt === 'number' ? value.updatedAt : now
  return {
    id: value.id,
    name: value.name,
    device: value.type === 'App only' ? 'desktop' : 'web',
    createdAt: updatedAt,
    updatedAt,
    thumbnail
  }
}

/** Old catalogs merged by id, newest entry first. Nothing is removed from localStorage. */
export function readLegacyProjects(now = Date.now(), storage = browserStorage()): Project[] {
  if (!storage) return []
  const merged = new Map<string, Project>()
  for (const key of storageKeys(storage)) {
    if (key !== CATALOG_KEY && !key.startsWith(`${CATALOG_KEY}:`)) continue
    try {
      const entries: unknown = JSON.parse(storage.getItem(key) ?? '[]')
      if (!Array.isArray(entries)) continue
      for (const entry of entries) {
        const project = legacyProject(entry, now, storage)
        if (!project) continue
        const known = merged.get(project.id)
        if (!known || project.updatedAt > known.updatedAt) merged.set(project.id, project)
      }
    } catch {
      console.warn(`[Projects] Ignoring an unreadable old catalog (${key}).`)
    }
  }
  return [...merged.values()].sort((a, b) => b.updatedAt - a.updatedAt)
}
