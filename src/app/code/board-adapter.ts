import type { SceneGraph } from '@open-pencil/scene-graph'

import type { EditorStore } from '@/app/editor/active-store'
import { collectBoardNodeIds, resolvePreferredBoardId } from '@/app/editor/boards/scope'

export type BoardTarget = 'html-css' | 'openpencil-jsx' | 'tailwind-jsx' | (string & {})

export interface BoardSnapshot {
  graph: SceneGraph
  boardId: string
  boardName: string
  sourceNodeIds: ReadonlySet<string>
}

export interface BoardCodeArtifact {
  target: BoardTarget
  boardId: string
  boardName: string
  content: string
  mimeType: string
  sourceNodeIds: ReadonlySet<string>
}

export interface BoardTargetAdapter {
  readonly target: BoardTarget
  readonly label: string
  generate(snapshot: BoardSnapshot): Promise<BoardCodeArtifact> | BoardCodeArtifact
}

export function createBoardSnapshot(
  store: EditorStore,
  requestedBoardId?: string
): BoardSnapshot | null {
  const boardId =
    requestedBoardId ??
    resolvePreferredBoardId(store.graph, store.state.currentPageId, store.state.selectedIds)
  if (!boardId) return null

  const board = store.graph.getNode(boardId)
  if (board?.type !== 'FRAME') return null

  return {
    graph: store.graph,
    boardId,
    boardName: board.name,
    sourceNodeIds: collectBoardNodeIds(store.graph, boardId)
  }
}
