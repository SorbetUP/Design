import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'

/**
 * A board is currently a top-level FRAME on a page. Keeping this predicate
 * structural lets the existing SceneGraph remain the document source of truth.
 */
export function isBoardRoot(graph: SceneGraph, nodeId: string, pageId: string): boolean {
  const node = graph.getNode(nodeId)
  return node?.type === 'FRAME' && node.parentId === pageId
}

/** Returns the board containing a node, or null for page-level freeform content. */
export function resolveBoardId(graph: SceneGraph, nodeId: string, pageId: string): string | null {
  let node = graph.getNode(nodeId)
  const visited = new Set<string>()

  while (node && !visited.has(node.id)) {
    visited.add(node.id)
    if (isBoardRoot(graph, node.id, pageId)) return node.id
    node = node.parentId ? graph.getNode(node.parentId) : undefined
  }

  return null
}

export function getBoardRoots(graph: SceneGraph, pageId: string): SceneNode[] {
  return graph.getChildren(pageId).filter((node) => isBoardRoot(graph, node.id, pageId))
}

/** Returns every visible frame-like interface on a page in document order. */
export function getPreviewFrames(graph: SceneGraph, pageId: string): SceneNode[] {
  const frames: SceneNode[] = []

  function visit(node: SceneNode): void {
    if (node.type === 'FRAME' && node.visible) frames.push(node)
    for (const child of graph.getChildren(node.id)) visit(child)
  }

  for (const child of graph.getChildren(pageId)) visit(child)
  return frames
}

export function resolvePreferredBoardId(
  graph: SceneGraph,
  pageId: string,
  selectedIds: Iterable<string>
): string | null {
  const selectedScope = resolveBoardScope(graph, { pageId, selectedIds })
  const selectedBoardId = selectedScope.boardIds.values().next().value
  const firstBoard = getBoardRoots(graph, pageId).at(0)
  return selectedBoardId ?? firstBoard?.id ?? null
}

export function collectBoardNodeIds(graph: SceneGraph, boardId: string): Set<string> {
  const nodeIds = new Set<string>()
  const board = graph.getNode(boardId)
  if (!board) return nodeIds

  const pending = [board.id]
  while (pending.length > 0) {
    const nodeId = pending.pop()
    if (!nodeId || nodeIds.has(nodeId)) continue
    nodeIds.add(nodeId)
    const node = graph.getNode(nodeId)
    if (node) pending.push(...node.childIds)
  }

  return nodeIds
}

export interface BoardScopeRequest {
  pageId: string
  /** Explicit board ids take precedence over selection-derived board ids. */
  boardIds?: Iterable<string>
  selectedIds?: Iterable<string>
}

export interface BoardScope {
  pageId: string
  boardIds: ReadonlySet<string>
  nodeIds: ReadonlySet<string>
  /** Page-level nodes outside all selected boards, including their descendants. */
  freeformNodeIds: ReadonlySet<string>
}

function collectSubtree(graph: SceneGraph, rootId: string, into: Set<string>): void {
  const pending = [rootId]
  while (pending.length > 0) {
    const nodeId = pending.pop()
    if (!nodeId || into.has(nodeId)) continue
    into.add(nodeId)
    const node = graph.getNode(nodeId)
    if (node) pending.push(...node.childIds)
  }
}

/**
 * Resolves the smallest deterministic document scope for AI/code operations.
 * An empty selection resolves to an empty board scope rather than leaking the
 * whole page into a consumer that forgot to choose a board.
 */
export function resolveBoardScope(graph: SceneGraph, request: BoardScopeRequest): BoardScope {
  const boardIds = new Set<string>()
  const requestedBoardIds = request.boardIds

  if (requestedBoardIds) {
    for (const boardId of requestedBoardIds) {
      if (isBoardRoot(graph, boardId, request.pageId)) boardIds.add(boardId)
    }
  } else if (request.selectedIds) {
    for (const selectedId of request.selectedIds) {
      const boardId = resolveBoardId(graph, selectedId, request.pageId)
      if (boardId) boardIds.add(boardId)
    }
  }

  const nodeIds = new Set<string>()
  for (const boardId of boardIds) {
    for (const nodeId of collectBoardNodeIds(graph, boardId)) nodeIds.add(nodeId)
  }

  const freeformNodeIds = new Set<string>()
  for (const pageChild of graph.getChildren(request.pageId)) {
    if (!boardIds.has(pageChild.id)) collectSubtree(graph, pageChild.id, freeformNodeIds)
  }

  return { pageId: request.pageId, boardIds, nodeIds, freeformNodeIds }
}
