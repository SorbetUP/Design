import { renderTreeNode } from '@open-pencil/core/design-jsx'
import type { FigmaAPI } from '@open-pencil/core/figma-api'
import {
  ALL_TOOLS,
  registerComponentCatalog,
  isAtomicTool,
  isToolExposed
} from '@open-pencil/core/tools'
import type { JSONObject } from '@open-pencil/scene-graph/primitives'

import {
  filterBoardScopedToolResult,
  rememberAgentBoard,
  prepareBoardScopedToolArgs
} from '@/app/ai/board-scope'
import type { AutomationTarget } from '@/app/automation/bridge/target'
import { executeAtomicEditorTool, runWithLayout } from '@/app/automation/execution/editor'
import { ensureGraphFonts } from '@/app/editor/fonts'
import { useLibraryService } from '@/app/libraries'

type FigmaFactory = (store: AutomationTarget['store'], pageId?: string) => FigmaAPI

function rememberCreated(store: AutomationTarget['store'], result: unknown): void {
  if (typeof result !== 'object' || result === null || !('id' in result)) return
  if (typeof result.id === 'string') rememberAgentBoard(store, result.id)
}

/**
 * Filters a tool result to the agent's scope. A screen created directly on a page, possibly not
 * the active one, is outside the selected boards: it is reported and stays within the agent's reach.
 */
function scopedResult(
  store: AutomationTarget['store'],
  result: unknown,
  parentId: unknown,
  pageId: string
): unknown {
  const createdPage =
    typeof parentId === 'string' && store.graph.getNode(parentId)?.type === 'CANVAS'
      ? parentId
      : null
  if (createdPage) rememberCreated(store, result)
  return filterBoardScopedToolResult(store, result, { pageId: createdPage ?? pageId })
}

export function createAutomationToolHandler(makeFigma: FigmaFactory) {
  async function handleToolRender(
    target: AutomationTarget,
    toolArgs: Record<string, unknown>
  ): Promise<unknown> {
    const store = target.store
    const tree = toolArgs.tree as Parameters<typeof renderTreeNode>[1]
    const result = await store.runMutationWithLayout(
      () =>
        renderTreeNode(store.graph, tree, {
          parentId: (toolArgs.parent_id as string | undefined) ?? target.pageId,
          x: toolArgs.x as number | undefined,
          y: toolArgs.y as number | undefined
        }),
      target.pageId,
      async (node) => {
        await ensureGraphFonts(store.graph, [node.id], store.renderer)
      }
    )
    store.requestRender()
    store.flashNodes([result.id])
    const summary = {
      id: result.id,
      name: result.name,
      type: result.type,
      children: result.childIds
    }
    return { ok: true, result: scopedResult(store, summary, toolArgs.parent_id, target.pageId) }
  }

  return async function handleTool(target: AutomationTarget, args: unknown): Promise<unknown> {
    const toolName = (args as { name?: string }).name
    const toolArgs = (args as { args?: Record<string, unknown> }).args ?? {}
    if (!toolName) throw new Error('Missing "name" in args')

    if (toolName === 'render' && toolArgs.tree) {
      const scopedArgs = prepareBoardScopedToolArgs(
        target.store,
        { name: 'render', mutates: true },
        toolArgs,
        { pageId: target.pageId }
      )
      return handleToolRender(target, scopedArgs)
    }

    const def = ALL_TOOLS.find((t) => t.name === toolName && isToolExposed(t, 'mcp'))
    if (!def) throw new Error(`Unknown tool: ${toolName}`)
    const store = target.store
    const libraryService = useLibraryService()
    libraryService.bindEditor(store)
    registerComponentCatalog(store.graph, libraryService)
    const figma = makeFigma(store, target.pageId)
    const scopedArgs = prepareBoardScopedToolArgs(store, def, toolArgs, {
      pageId: target.pageId
    })
    let result: unknown
    if (isAtomicTool(def)) {
      result = await executeAtomicEditorTool(store, figma, def, scopedArgs)
    } else if (def.mutates) {
      result = await runWithLayout(store, figma, () => def.execute(figma, scopedArgs))
    } else {
      result = await def.execute(figma, scopedArgs)
    }

    if (def.mutates) {
      store.requestRender()
      store.flashNodes(extractNodeIds(result))
    }
    return { ok: true, result: scopedResult(store, result, scopedArgs.parent_id, target.pageId) }
  }
}

function extractNodeIds(result: unknown): string[] {
  if (!result || typeof result !== 'object') return []
  const obj = result as JSONObject
  if (typeof obj.deleted === 'string') return []
  const ids: string[] = []
  if (typeof obj.id === 'string') ids.push(obj.id)
  if (Array.isArray(obj.results)) {
    for (const item of obj.results) {
      if (item && typeof item === 'object' && typeof (item as JSONObject).id === 'string')
        ids.push((item as JSONObject).id as string)
    }
  }
  return ids
}
