import {
  createEmptyScreenModel,
  migrateScreenModel,
  type SceneNode,
  type ScreenModel,
  validateScreenModel
} from '@open-pencil/scene-graph'

import type { EditorStore } from '@/app/editor/active-store'

type StoredSnapshot = [string, SceneNode][]
type LegacyDocument = {
  version: 1
  snapshot: StoredSnapshot
  images: [string, string][]
  screenModel?: ScreenModel
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index)
  return bytes
}

function isLegacyDocument(value: unknown): value is LegacyDocument {
  if (typeof value !== 'object' || value === null) return false
  if (!('version' in value) || value.version !== 1 || !('snapshot' in value)) return false
  return (
    Array.isArray(value.snapshot) &&
    value.snapshot.every((entry) => Array.isArray(entry) && entry.length === 2)
  )
}

/** Read the single-page JSON format used before projects were stored as `.fig`. */
export function restoreLegacyDocument(store: EditorStore, document: unknown): boolean {
  if (!isLegacyDocument(document)) return false
  const snapshot = new Map(document.snapshot)
  const screenModel = migrateScreenModel(document.screenModel) ?? createEmptyScreenModel()
  const storedPage = [...snapshot.values()].find((node) => node.type === 'CANVAS')
  if (!storedPage) return false
  snapshot.set(store.state.currentPageId, {
    ...structuredClone(storedPage),
    id: store.state.currentPageId
  })
  for (const [hash, encoded] of document.images) {
    try {
      store.graph.images.set(hash, base64ToBytes(encoded))
    } catch (error) {
      // A single corrupt image should not make the whole project unloadable.
      console.warn(`[Projects] Could not restore image ${hash}.`, error)
    }
  }
  store.restorePageFromSnapshot(snapshot)
  store.graph.setScreenModel(
    validateScreenModel(screenModel, store.graph).length === 0
      ? screenModel
      : createEmptyScreenModel()
  )
  return true
}
