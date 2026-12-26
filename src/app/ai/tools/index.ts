import { jsonSchema, tool } from 'ai'

import {
  CORE_TOOLS,
  EXTENDED_TOOLS,
  registerComponentCatalog,
  isAtomicTool,
  toolsToAI
} from '@open-pencil/core/tools'
import type { StepBudget, ToolLogEntry } from '@open-pencil/core/tools'
import type { SceneNode } from '@open-pencil/scene-graph'

import { filterBoardScopedToolResult, prepareBoardScopedToolArgs } from '@/app/ai/board-scope'
import { makeFigmaFromStore } from '@/app/automation/bridge/figma-factory'
import { executeAtomicEditorTool, runWithLayout } from '@/app/automation/execution/editor'
import { getActiveEditorStore } from '@/app/editor/active-store'
import type { EditorStore } from '@/app/editor/active-store'
import { useLibraryService } from '@/app/libraries'

export const MAX_AGENT_STEPS = 50

const COMPACT_CORE_TOOL_NAMES = new Set([
  'get_selection',
  'get_node',
  'get_jsx',
  'render',
  'describe',
  'select_nodes'
])

const COMPACT_EXTENDED_TOOL_NAMES = new Set<string>()

const COMPACT_EMPTY_SCHEMA = jsonSchema<Record<string, never>>({
  type: 'object',
  properties: {},
  additionalProperties: false
})

const COMPACT_NODE_SCHEMA = jsonSchema<{
  id: string
  depth?: number
}>({
  type: 'object',
  properties: {
    id: { type: 'string', description: 'Node ID to inspect.' },
    depth: { type: 'number', description: 'Optional child depth. Use 0 for the node only.' }
  },
  required: ['id'],
  additionalProperties: false
})

const COMPACT_JSX_SCHEMA = jsonSchema<{
  id: string
}>({
  type: 'object',
  properties: {
    id: { type: 'string', description: 'Node ID to read as editable JSX.' }
  },
  required: ['id'],
  additionalProperties: false
})

const COMPACT_DESCRIBE_SCHEMA = jsonSchema<{
  id: string
  depth?: number
  grid?: number
}>({
  type: 'object',
  properties: {
    id: { type: 'string', description: 'One node ID to describe.' },
    depth: { type: 'number', description: 'Optional description depth, up to 5.' },
    grid: { type: 'number', description: 'Optional alignment grid size.' }
  },
  required: ['id'],
  additionalProperties: false
})

const COMPACT_SELECT_SCHEMA = jsonSchema<{
  ids: string[]
}>({
  type: 'object',
  properties: {
    ids: { type: 'array', items: { type: 'string' }, description: 'Node IDs to select.' }
  },
  required: ['ids'],
  additionalProperties: false
})

const COMPACT_RENDER_SCHEMA = jsonSchema<{
  jsx: string
  parent_id?: string
  replace_id?: string
  insert_index?: number
  x?: number
  y?: number
}>({
  type: 'object',
  properties: {
    jsx: { type: 'string', description: 'JSX to render as editable OpenPencil nodes.' },
    parent_id: { type: 'string', description: 'Optional board or parent node ID.' },
    replace_id: { type: 'string', description: 'Optional node ID to replace in place.' },
    insert_index: { type: 'number', description: 'Optional child insertion index.' },
    x: { type: 'number', description: 'Optional root X position.' },
    y: { type: 'number', description: 'Optional root Y position.' }
  },
  required: ['jsx'],
  additionalProperties: false
})

class RunState {
  toolLog: ToolLogEntry[] = []
  currentSteps = 0

  resetSteps(): void {
    this.currentSteps = 0
  }

  hitLimit(): boolean {
    return this.currentSteps >= MAX_AGENT_STEPS
  }

  clear(): void {
    this.toolLog = []
    this.currentSteps = 0
  }
}

const runStates = new WeakMap<EditorStore, RunState>()

function getRunState(store?: EditorStore): RunState {
  const target = store ?? getActiveEditorStore()
  const existing = runStates.get(target)
  if (existing) return existing
  const created = new RunState()
  runStates.set(target, created)
  return created
}

export function getToolLogEntries(store?: EditorStore): ToolLogEntry[] {
  return getRunState(store).toolLog
}

export function recordStep(store?: EditorStore): void {
  getRunState(store).currentSteps++
}

export function resetRunSteps(store?: EditorStore): void {
  getRunState(store).resetSteps()
}

export function didHitStepLimit(store?: EditorStore): boolean {
  return getRunState(store).hitLimit()
}

export function clearToolLogEntries(store?: EditorStore): void {
  getRunState(store).clear()
}

export function createAITools(store: EditorStore, options: { compact?: boolean } = {}) {
  let beforeSnapshot: Map<string, SceneNode> | null = null
  const runState = getRunState(store)
  const libraryService = useLibraryService()
  libraryService.bindEditor(store)
  registerComponentCatalog(store.graph, libraryService)

  const definitions = options.compact
    ? [
        ...CORE_TOOLS.filter((def) => COMPACT_CORE_TOOL_NAMES.has(def.name)),
        ...EXTENDED_TOOLS.filter((def) => COMPACT_EXTENDED_TOOL_NAMES.has(def.name))
      ]
    : [
        ...CORE_TOOLS,
        ...EXTENDED_TOOLS.filter((def) =>
          ['get_components', 'list_libraries', 'insert_library_component'].includes(def.name)
        )
      ]

  return toolsToAI(
    definitions,
    {
      getFigma: () => makeFigmaFromStore(store),
      executeTool: async (def, figma, args) => {
        const scopedArgs = prepareBoardScopedToolArgs(store, def, args)
        if (isAtomicTool(def)) {
          const result = await executeAtomicEditorTool(store, figma, def, scopedArgs, {
            label: 'AI'
          })
          return filterBoardScopedToolResult(store, result)
        }
        if (def.mutates) beforeSnapshot = store.snapshotPage()
        const result = def.mutates
          ? runWithLayout(store, figma, () => def.execute(figma, scopedArgs))
          : def.execute(figma, scopedArgs)
        return filterBoardScopedToolResult(store, await result)
      },
      onAfterExecute: async (def) => {
        if (isAtomicTool(def)) return
        if (def.mutates) {
          store.requestRender()
          if (beforeSnapshot) {
            const before = beforeSnapshot
            const after = store.snapshotPage()
            store.pushUndoEntry({
              label: `AI: ${def.name}`,
              forward: () => store.restorePageFromSnapshot(after),
              inverse: () => store.restorePageFromSnapshot(before)
            })
            beforeSnapshot = null
          }
        }
      },
      onFlashNodes: (nodeIds) => {
        store.renderer?.aiClearActive()
        if (nodeIds.length > 0) {
          store.aiFlashDone(nodeIds)
        }
      },
      onToolLog: (entry) => {
        runState.toolLog.push(entry)
      },
      getStepBudget: (): StepBudget => ({
        current: runState.currentSteps,
        max: MAX_AGENT_STEPS
      }),
      schemaOverrides: options.compact
        ? {
            get_selection: COMPACT_EMPTY_SCHEMA,
            get_node: COMPACT_NODE_SCHEMA,
            get_jsx: COMPACT_JSX_SCHEMA,
            render: COMPACT_RENDER_SCHEMA,
            describe: COMPACT_DESCRIBE_SCHEMA,
            select_nodes: COMPACT_SELECT_SCHEMA
          }
        : undefined
    },
    { tool }
  )
}

export type AITools = ReturnType<typeof createAITools>
