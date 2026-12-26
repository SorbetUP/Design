import type { FileUIPart } from 'ai'

import { encodeBase64 } from '@open-pencil/core/bytes'
import type { SceneNode } from '@open-pencil/scene-graph'

import type { NodePresentation } from '@/app/ai/attachment/presentation/types'
import { boundedImageScale } from '@/app/ai/tools/vision'
import type { EditorStore } from '@/app/editor/active-store'

const VISUAL_CONTEXT_MAX_EDGE = 1280

export interface VisualContextAttachment {
  file: FileUIPart
  presentation: NodePresentation
  nodeId: string
}

function imageNode(node: SceneNode): boolean {
  return node.type === 'RECTANGLE' && node.fills.some((fill) => fill.type === 'IMAGE')
}

function safeFileName(value: string): string {
  const name = value
    .trim()
    .replace(/[^\p{L}\p{N}._-]+/gu, '-')
    .replace(/^-+|-+$/g, '')
  return name || 'board'
}

function isDescendantOf(store: EditorStore, nodeId: string, rootId: string): boolean {
  let node = store.graph.getNode(nodeId)
  const visited = new Set<string>()
  while (node && !visited.has(node.id)) {
    if (node.id === rootId) return true
    visited.add(node.id)
    node = node.parentId ? store.graph.getNode(node.parentId) : undefined
  }
  return false
}

export function imageNodesInBoard(store: EditorStore, boardId: string): SceneNode[] {
  return [...store.graph.getAllNodes()].filter(
    (node) => imageNode(node) && isDescendantOf(store, node.id, boardId)
  )
}

export async function renderVisualContextAttachment(
  store: EditorStore,
  messageId: string,
  nodeId: string,
  name?: string
): Promise<VisualContextAttachment | null> {
  const node = store.graph.getNode(nodeId)
  if (!node || node.type === 'CANVAS') return null
  const scale = boundedImageScale(node.width, node.height, VISUAL_CONTEXT_MAX_EDGE)
  if (scale <= 0) return null
  const data = await store.renderExportImage([node.id], scale, 'PNG', store.state.currentPageId)
  if (!data || data.length === 0) return null

  const label = name?.trim() || node.name.trim() || node.type
  const fileName = `${safeFileName(label)}.png`
  const previewBytes = new Uint8Array(data)
  return {
    nodeId: node.id,
    file: {
      type: 'file',
      mediaType: 'image/png',
      filename: fileName,
      url: `data:image/png;base64,${encodeBase64(data)}`
    },
    presentation: {
      id: crypto.randomUUID(),
      messageId,
      kind: 'node',
      name: label,
      preview: new Blob([previewBytes.buffer], { type: 'image/png' }),
      nodeId: node.id,
      nodeType: node.type,
      originalSize: { x: node.width, y: node.height }
    }
  }
}
