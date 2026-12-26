import { isRecord, RequestError } from '@/app/http/json'
import { IS_BROWSER } from '@/constants'

import { workspaceRequest } from './api'
import type {
  OnlookReference,
  OnlookBrandTheme,
  OnlookResponsivePreset,
  OnlookWorkspaceComment,
  OnlookToken,
  OnlookWorkspaceSnapshot,
  WorkspaceConnectionMode
} from './types'
import { DEFAULT_RESPONSIVE_PRESETS, DEFAULT_WORKSPACE_SNAPSHOT } from './types'

export const ONLOOK_WORKSPACE_FORMAT = 'openpencil-onlook-workspace'
export const ONLOOK_WORKSPACE_VERSION = 1
const STORAGE_KEY = 'openpencil:onlook-workspace'
const SERVER_URL_KEY = 'openpencil:workspace-server-url'
const CHANGE_EVENT = 'openpencil:onlook-workspace-changed'

function stringValue(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback
}

function connectionMode(value: unknown, serverURL: string): WorkspaceConnectionMode {
  return value === 'server' || (value === undefined && Boolean(serverURL.trim()))
    ? 'server'
    : 'local'
}

function reflection(value: unknown): OnlookWorkspaceSnapshot['reflection'] {
  return value === 'low' || value === 'medium' ? value : 'high'
}

/** The entries of a list that are objects with a non-empty name. */
function namedRecords(value: unknown) {
  if (!Array.isArray(value)) return []
  return value.flatMap((item: unknown, index) => {
    if (!isRecord(item)) return []
    const name = stringValue(item.name, '').trim()
    return name ? [{ item, name, index }] : []
  })
}

function normalizeTokens(value: unknown): OnlookToken[] {
  let entries: Array<{ item: unknown; index: number }> = []
  if (Array.isArray(value)) {
    entries = value.map((item, index) => ({ item, index }))
  } else if (isRecord(value)) {
    entries = Object.entries(value).map(([name, tokenValue], index) => ({
      item: { name, value: tokenValue },
      index
    }))
  }
  return entries.flatMap(({ item, index }) => {
    if (!isRecord(item)) return []
    const name = stringValue(item.name, '').trim()
    const tokenValue = stringValue(item.value, '').trim()
    if (!name || !tokenValue) return []
    const category = ['color', 'typography', 'spacing', 'other'].includes(item.category as string)
      ? (item.category as OnlookToken['category'])
      : 'other'
    return [
      {
        id: stringValue(item.id, `token-${index}`),
        name,
        value: tokenValue,
        category,
        graphVariableId: stringValue(item.graphVariableId, '') || undefined
      }
    ]
  })
}

function normalizeComments(value: unknown): OnlookWorkspaceComment[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item, index) => {
    if (!isRecord(item)) return []
    const text = stringValue(item.text, '').trim()
    const author = stringValue(item.author, '').trim()
    if (!text || !author) return []
    return [
      {
        id: stringValue(item.id, `comment-${index}`),
        author,
        text,
        createdAt: stringValue(item.createdAt, new Date().toISOString()),
        resolved: item.resolved === true
      }
    ]
  })
}

function normalizePresets(value: unknown): OnlookResponsivePreset[] {
  if (!Array.isArray(value)) return DEFAULT_RESPONSIVE_PRESETS.map((preset) => ({ ...preset }))
  return value.flatMap((item, index) => {
    if (!isRecord(item)) return []
    const width = typeof item.width === 'number' && item.width > 0 ? item.width : 0
    const height = typeof item.height === 'number' && item.height > 0 ? item.height : 0
    const name = stringValue(item.name, '').trim()
    if (!name || !width || !height) return []
    return [
      {
        id: stringValue(item.id, `preset-${index}`),
        name,
        width,
        height,
        enabled: item.enabled !== false
      }
    ]
  })
}

function normalizeReferences(value: unknown): OnlookReference[] {
  return namedRecords(value).flatMap(({ item, name, index }) => {
    const validKinds = ['interface', 'image', 'link', 'component', 'file']
    const kind = validKinds.includes(item.kind as string)
      ? (item.kind as OnlookReference['kind'])
      : 'file'
    const dataURL = stringValue(item.dataUrl, '')
    return [
      {
        id: stringValue(item.id, `reference-${index}`),
        name,
        kind,
        url: stringValue(item.url, '') || undefined,
        dataUrl: dataURL.length <= 2_000_000 ? dataURL || undefined : undefined,
        path: stringValue(item.path, '') || undefined,
        mimeType: stringValue(item.mimeType, '') || undefined,
        size: typeof item.size === 'number' ? item.size : undefined,
        relativePath: stringValue(item.relativePath, '') || undefined,
        content: stringValue(item.content, '') || undefined,
        addedAt: stringValue(item.addedAt, new Date().toISOString())
      }
    ]
  })
}

function normalizeThemes(value: unknown): OnlookBrandTheme[] {
  return namedRecords(value).flatMap(({ item, name, index }) => {
    const now = new Date().toISOString()
    const referenceIds = Array.isArray(item.referenceIds)
      ? item.referenceIds.filter(
          (id): id is string => typeof id === 'string' && id.trim().length > 0
        )
      : []
    return [
      {
        id: stringValue(item.id, `theme-${index}`),
        name,
        description: stringValue(item.description, ''),
        guidance: stringValue(item.guidance, ''),
        referenceIds: [...new Set(referenceIds)],
        tokens: normalizeTokens(item.tokens),
        createdAt: stringValue(item.createdAt, now),
        updatedAt: stringValue(item.updatedAt, now)
      }
    ]
  })
}

export function normalizeWorkspaceSnapshot(value: unknown): OnlookWorkspaceSnapshot {
  const source = isRecord(value) ? value : {}
  const references = normalizeReferences(source.references)
  const referenceIds = new Set(references.map((reference) => reference.id))
  const themes = normalizeThemes(source.themes).map((theme) => ({
    ...theme,
    referenceIds: theme.referenceIds.filter((id) => referenceIds.has(id))
  }))
  return {
    version: 1,
    projectPrompt: stringValue(source.projectPrompt, ''),
    connectionMode: connectionMode(source.connectionMode, stringValue(source.serverUrl, '')),
    serverUrl: stringValue(source.serverUrl, ''),
    model: stringValue(source.model, DEFAULT_WORKSPACE_SNAPSHOT.model),
    reflection: reflection(source.reflection),
    tokens: normalizeTokens(source.tokens),
    responsivePresets: normalizePresets(source.responsivePresets),
    references,
    themes,
    activeThemeId:
      typeof source.activeThemeId === 'string' &&
      themes.some((theme) => theme.id === source.activeThemeId)
        ? source.activeThemeId
        : (themes[0]?.id ?? null),
    comments: normalizeComments(source.comments),
    updatedAt: stringValue(source.updatedAt, '')
  }
}

export function workspaceStorageKey(documentId = 'default'): string {
  return `${STORAGE_KEY}:${encodeURIComponent(documentId || 'default')}`
}

export function loadConfiguredWorkspaceServerURL(): string {
  if (!IS_BROWSER) return ''
  // oxlint-disable-next-line open-pencil/no-direct-storage-access
  return window.localStorage.getItem(SERVER_URL_KEY)?.trim() || ''
}

export function saveConfiguredWorkspaceServerURL(serverURL: string): void {
  if (!IS_BROWSER) return
  // oxlint-disable-next-line open-pencil/no-direct-storage-access
  window.localStorage.setItem(SERVER_URL_KEY, serverURL.trim())
}

export function loadWorkspaceSnapshot(documentId?: string): OnlookWorkspaceSnapshot {
  if (!IS_BROWSER) return normalizeWorkspaceSnapshot(DEFAULT_WORKSPACE_SNAPSHOT)
  try {
    // This module is the dedicated persistence boundary for workspace data.
    // oxlint-disable-next-line open-pencil/no-direct-storage-access
    const raw = window.localStorage.getItem(workspaceStorageKey(documentId))
    return normalizeWorkspaceSnapshot(raw ? JSON.parse(raw) : DEFAULT_WORKSPACE_SNAPSHOT)
  } catch {
    return normalizeWorkspaceSnapshot(DEFAULT_WORKSPACE_SNAPSHOT)
  }
}

export function saveWorkspaceSnapshot(
  snapshot: OnlookWorkspaceSnapshot,
  documentId?: string
): OnlookWorkspaceSnapshot {
  const next = normalizeWorkspaceSnapshot({ ...snapshot, updatedAt: new Date().toISOString() })
  if (IS_BROWSER) {
    // This module is the dedicated persistence boundary for workspace data.
    // oxlint-disable-next-line open-pencil/no-direct-storage-access
    window.localStorage.setItem(workspaceStorageKey(documentId), JSON.stringify(next))
    window.dispatchEvent(
      new CustomEvent(CHANGE_EVENT, {
        detail: { key: workspaceStorageKey(documentId), snapshot: next }
      })
    )
  }
  return next
}

export function subscribeToWorkspaceChanges(
  listener: (snapshot: OnlookWorkspaceSnapshot) => void,
  documentId?: string
) {
  if (!IS_BROWSER) return () => undefined
  const onStorage = (event: StorageEvent) => {
    if (event.key !== workspaceStorageKey(documentId)) return
    if (!event.newValue) return
    try {
      listener(normalizeWorkspaceSnapshot(JSON.parse(event.newValue)))
    } catch (error) {
      console.warn('Ignoring malformed workspace update:', error)
    }
  }
  const onCustomEvent = (event: Event) => {
    const detail = (event as CustomEvent<unknown>).detail
    if (!isRecord(detail) || detail.key !== workspaceStorageKey(documentId)) return
    listener(normalizeWorkspaceSnapshot(detail.snapshot))
  }
  window.addEventListener('storage', onStorage)
  window.addEventListener(CHANGE_EVENT, onCustomEvent)
  return () => {
    window.removeEventListener('storage', onStorage)
    window.removeEventListener(CHANGE_EVENT, onCustomEvent)
  }
}

export function toWorkspaceManifest(snapshot: OnlookWorkspaceSnapshot): string {
  return JSON.stringify(
    {
      format: ONLOOK_WORKSPACE_FORMAT,
      version: ONLOOK_WORKSPACE_VERSION,
      workspace: normalizeWorkspaceSnapshot(snapshot)
    },
    null,
    2
  )
}

export function fromWorkspaceManifest(raw: string): OnlookWorkspaceSnapshot {
  const parsed: unknown = JSON.parse(raw)
  if (!isRecord(parsed)) throw new Error('Invalid workspace manifest')
  const workspace = isRecord(parsed.workspace) ? parsed.workspace : parsed
  return normalizeWorkspaceSnapshot(workspace)
}

function workspacePath(documentId: string): string {
  return `/api/workspaces/${encodeURIComponent(documentId)}`
}

export async function loadRemoteWorkspaceSnapshot(
  serverURL: string,
  documentId: string
): Promise<OnlookWorkspaceSnapshot | null> {
  let payload: unknown
  try {
    payload = await workspaceRequest(serverURL, workspacePath(documentId), {
      errorMessage: 'Workspace request failed'
    })
  } catch (error) {
    if (error instanceof RequestError && error.status === 404) return null
    throw error
  }
  return normalizeWorkspaceSnapshot(
    isRecord(payload) && 'workspace' in payload ? payload.workspace : payload
  )
}

export async function saveRemoteWorkspaceSnapshot(
  serverURL: string,
  documentId: string,
  snapshot: OnlookWorkspaceSnapshot
): Promise<OnlookWorkspaceSnapshot> {
  const payload = await workspaceRequest(serverURL, workspacePath(documentId), {
    method: 'PUT',
    body: { workspace: normalizeWorkspaceSnapshot(snapshot) },
    errorMessage: 'Workspace save failed'
  })
  return normalizeWorkspaceSnapshot(
    isRecord(payload) && 'workspace' in payload ? payload.workspace : snapshot
  )
}
