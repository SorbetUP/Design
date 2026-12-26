import type { ToolDef } from '@open-pencil/core/tools'

import type { EditorStore } from '@/app/editor/active-store'
import {
  collectBoardNodeIds,
  getBoardRoots,
  resolveBoardScope,
  type BoardScope
} from '@/app/editor/boards/scope'

const NODE_REFERENCE_KEYS = new Set([
  'id',
  'ids',
  'nodeId',
  'nodeIds',
  'node_id',
  'node_ids',
  'parentId',
  'rootId',
  'replaceId',
  'targetId',
  'targetIds',
  'parent_id',
  'root_id',
  'replace_id',
  'target_id',
  'target_ids'
])

const DEFAULT_TO_BOARD_TOOLS = new Set([
  'render',
  'create_shape',
  'create_instance',
  'create_slice',
  'create_vector',
  'import_svg',
  'insert_icon',
  'insert_library_component'
])
const NODE_COLLECTION_KEYS = new Set(['children', 'nodes', 'selection', 'ids', 'nodeIds'])
type ResultRecord = { [key: string]: unknown }

export interface AIScopeOptions {
  pageId?: string
  selectedIds?: Iterable<string>
}

/** Components are the document's design system: always readable and reusable, on any page. */
function collectComponentNodeIds(store: EditorStore, into: Set<string>): void {
  for (const node of store.graph.getAllNodes()) {
    if (node.type !== 'COMPONENT' && node.type !== 'COMPONENT_SET') continue
    for (const id of collectBoardNodeIds(store.graph, node.id)) into.add(id)
  }
}

/** Screens agents added to a page: they stay editable whatever the person has selected. */
const agentBoards = new WeakMap<EditorStore, Set<string>>()

export function rememberAgentBoard(store: EditorStore, nodeId: string): void {
  const boards = agentBoards.get(store) ?? new Set<string>()
  agentBoards.set(store, boards.add(nodeId))
}

function collectAgentBoardNodeIds(store: EditorStore, into: Set<string>): void {
  for (const boardId of agentBoards.get(store) ?? []) {
    if (!store.graph.getNode(boardId)) continue
    for (const id of collectBoardNodeIds(store.graph, boardId)) into.add(id)
  }
}

/** Boards the person pointed at. New content lands here when no parent is given. */
function resolveSelectedScope(store: EditorStore, options: AIScopeOptions): BoardScope {
  return resolveBoardScope(store.graph, {
    pageId: options.pageId ?? store.state.currentPageId,
    selectedIds: options.selectedIds ?? store.state.selectedIds
  })
}

/**
 * Selected boards, or every board of the page when none is selected, plus the
 * document's components and the screens agents created. Page-level freeform content stays out.
 */
export function resolveAIScope(store: EditorStore, options: AIScopeOptions = {}): BoardScope {
  const selected = resolveSelectedScope(store, options)
  const scope = selected.boardIds.size
    ? selected
    : resolveBoardScope(store.graph, {
        pageId: selected.pageId,
        boardIds: getBoardRoots(store.graph, selected.pageId).map((board) => board.id)
      })
  const nodeIds = new Set(scope.nodeIds)
  collectComponentNodeIds(store, nodeIds)
  collectAgentBoardNodeIds(store, nodeIds)
  const freeformNodeIds = new Set([...scope.freeformNodeIds].filter((id) => !nodeIds.has(id)))
  return { ...scope, nodeIds, freeformNodeIds }
}

function collectNodeReferences(
  store: EditorStore,
  value: unknown,
  key?: string,
  into: Set<string> = new Set()
): Set<string> {
  if (typeof value === 'string') {
    if (key && NODE_REFERENCE_KEYS.has(key) && store.graph.getNode(value)) into.add(value)
    return into
  }
  if (Array.isArray(value)) {
    for (const item of value) collectNodeReferences(store, item, key, into)
    return into
  }
  if (typeof value !== 'object' || value === null) return into
  for (const [childKey, childValue] of Object.entries(value)) {
    collectNodeReferences(store, childValue, childKey, into)
  }
  return into
}

function isPage(store: EditorStore, nodeId: unknown): boolean {
  return typeof nodeId === 'string' && store.graph.getNode(nodeId)?.type === 'CANVAS'
}

/** Pages are containers rather than content, and are never filtered out of results. */
function isHidden(store: EditorStore, scope: BoardScope, nodeId: string | null): boolean {
  return nodeId !== null && !scope.nodeIds.has(nodeId) && !isPage(store, nodeId)
}

function firstBoardId(scope: BoardScope): string | null {
  return scope.boardIds.size === 1 ? ([...scope.boardIds][0] ?? null) : null
}

function hasProperty(args: Record<string, unknown>, key: string): boolean {
  return Object.hasOwn(args, key)
}

/**
 * Applies the first board-scope guard at the AI tool boundary. This keeps the
 * existing OpenPencil tools and Figma adapter intact while preventing a tool
 * from reading or mutating page-level freeform nodes accidentally.
 */
export function prepareBoardScopedToolArgs(
  store: EditorStore,
  def: Pick<ToolDef, 'name' | 'mutates'>,
  rawArgs: Record<string, unknown>,
  options: AIScopeOptions = {}
): Record<string, unknown> {
  const scope = resolveAIScope(store, options)
  const references = collectNodeReferences(store, rawArgs)
  // A page is where new screens go, so naming one as the parent is not an escape from the scope.
  const pageParent = isPage(store, rawArgs.parent_id) ? rawArgs.parent_id : null
  const outOfScope = [...references].filter(
    (nodeId) => !scope.nodeIds.has(nodeId) && nodeId !== pageParent
  )
  if (outOfScope.length > 0) {
    throw new Error(
      `AI is scoped to interface boards. These nodes are outside the active board: ${outOfScope.join(', ')}`
    )
  }

  const boardId = firstBoardId(resolveSelectedScope(store, options))
  const args = { ...rawArgs }

  if (
    def.name === 'render' &&
    typeof args.replace_id === 'string' &&
    store.state.selectedIds.has(args.replace_id)
  ) {
    throw new Error(
      'Do not replace a selected or @-mentioned node with render replace_id. Keep its stable node ID and use get_node/get_jsx plus targeted modify tools, or render new children inside it with parent_id.'
    )
  }

  if (def.mutates && DEFAULT_TO_BOARD_TOOLS.has(def.name) && !hasProperty(args, 'parent_id')) {
    if (boardId) {
      args.parent_id = boardId
    } else {
      throw new Error(
        'Select exactly one interface board, or pass parent_id, before creating AI content.'
      )
    }
  }

  return args
}

function nodeIdFromResult(value: unknown, store: EditorStore): string | null {
  if (typeof value !== 'object' || value === null || !('id' in value)) return null
  const id = value.id
  return typeof id === 'string' && store.graph.getNode(id) ? id : null
}

function isResultRecord(value: unknown): value is ResultRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function filterBoardResultValue(
  store: EditorStore,
  scope: BoardScope,
  value: unknown,
  key?: string
): unknown {
  if (Array.isArray(value)) {
    return value
      .filter((item) => {
        const nodeId =
          typeof item === 'string' && key && NODE_COLLECTION_KEYS.has(key)
            ? (store.graph.getNode(item)?.id ?? null)
            : nodeIdFromResult(item, store)
        return !isHidden(store, scope, nodeId)
      })
      .map((item) => filterBoardResultValue(store, scope, item, key))
  }
  if (!isResultRecord(value)) return value

  const record = value
  const recordNodeId = nodeIdFromResult(record, store)
  if (isHidden(store, scope, recordNodeId)) return undefined
  const filtered: ResultRecord = {}
  for (const [childKey, childValue] of Object.entries(record)) {
    const next = filterBoardResultValue(store, scope, childValue, childKey)
    if (next !== undefined) filtered[childKey] = next
  }
  return filtered
}

/** Removes freeform nodes from read-tool payloads such as page trees and search results. */
export function filterBoardScopedToolResult(
  store: EditorStore,
  value: unknown,
  options: AIScopeOptions = {}
): unknown {
  return filterBoardResultValue(store, resolveAIScope(store, options), value)
}

export function describeAIScope(store: EditorStore, options: AIScopeOptions = {}): string {
  const scope = resolveSelectedScope(store, options)
  const boards = [...scope.boardIds]
    .map((id) => store.graph.getNode(id)?.name.trim() || id)
    .join(', ')
  const page = store.graph.getNode(scope.pageId)?.name.trim() || scope.pageId
  const freeformCount = [...scope.freeformNodeIds].length
  const boardRoots = getBoardRoots(store.graph, scope.pageId).length

  if (boards) {
    return `Page: ${page}\nActive interface board(s): ${boards}\nNodes in scope: ${scope.nodeIds.size}\nPage-level freeform nodes excluded: ${freeformCount}`
  }
  return `Page: ${page}\nNo interface board selected. ${boardRoots} board(s) available. Page-level freeform content is excluded from AI context.`
}
