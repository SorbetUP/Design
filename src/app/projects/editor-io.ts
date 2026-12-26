import { exportFigFile, parseFigFile } from '@open-pencil/core/io'
import { SceneGraph } from '@open-pencil/scene-graph'

import { applyImportedDocument } from '@/app/document/io/imported-document'
import type { EditorStore } from '@/app/editor/active-store'
import { INTERFACE_BOARD_PRESETS } from '@/app/editor/frame-presets'

import { readLegacyDocument } from './legacy'
import { restoreLegacyDocument } from './legacy-document'
import { findProject, loadProjects, readDocument, writeDocument } from './repository'
import type { ProjectSessionIO } from './session'
import type { ProjectDevice } from './types'

const THUMBNAIL_WIDTH = 480

const BOARD_PRESET_IDS: Record<ProjectDevice, string> = {
  web: 'interface-web',
  desktop: 'interface-desktop',
  tablet: 'interface-tablet',
  mobile: 'interface-mobile'
}

type StoredDocument = { kind: 'fig'; bytes: Uint8Array } | { kind: 'legacy'; value: unknown }

function bytesToDataURL(bytes: Uint8Array): string {
  let binary = ''
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000))
  }
  return `data:image/png;base64,${btoa(binary)}`
}

/** Preview of the first board; `undefined` keeps the previous one. */
async function renderThumbnail(store: EditorStore): Promise<string | undefined> {
  const pageId = store.graph.getPages()[0]?.id
  const board = pageId ? store.graph.getChildren(pageId)[0] : undefined
  if (!board || board.width <= 0) return undefined
  try {
    const scale = Math.min(1, THUMBNAIL_WIDTH / board.width)
    const image = await store.renderExportImage([board.id], scale, 'PNG', pageId)
    return image ? bytesToDataURL(image) : undefined
  } catch (error) {
    console.warn('[Projects] Could not render the preview.', error)
    return undefined
  }
}

function seedBoard(store: EditorStore, projectId: string): void {
  const project = findProject(projectId)
  const presetId = BOARD_PRESET_IDS[project?.device ?? 'web']
  const preset = INTERFACE_BOARD_PRESETS.find((entry) => entry.id === presetId)
  if (!preset) return
  const boardId = store.createFrameFromPreset(preset)
  store.graph.updateNode(boardId, { name: project?.name ?? preset.name })
  store.select([boardId])
}

export function createEditorProjectIO(store: EditorStore): ProjectSessionIO<StoredDocument> {
  return {
    async read(projectId) {
      await loadProjects()
      const bytes = await readDocument(projectId)
      if (bytes) return { kind: 'fig', bytes }
      const legacy = readLegacyDocument(projectId)
      return legacy ? { kind: 'legacy', value: legacy } : null
    },
    async apply(projectId, document) {
      if (document?.kind === 'fig') {
        // The copy keeps the stored bytes intact: parsing transfers the buffer to a worker.
        const graph = await parseFigFile(new Uint8Array(document.bytes).buffer)
        await applyImportedDocument(store, graph)
      } else {
        store.replaceGraph(new SceneGraph())
        store.undo.clear()
        if (!document || !restoreLegacyDocument(store, document.value)) seedBoard(store, projectId)
      }
      store.state.documentName = findProject(projectId)?.name ?? projectId
      store.zoomToFit()
      store.requestRender()
    },
    version: () => store.state.sceneVersion,
    async write(projectId) {
      const exported = exportFigFile(store.graph)
      const thumbnail = renderThumbnail(store)
      await writeDocument(projectId, await exported, await thumbnail)
    }
  }
}
