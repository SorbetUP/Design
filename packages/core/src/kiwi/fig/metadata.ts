import {
  createEmptyScreenModel,
  migrateScreenModel,
  validateScreenModel,
  type SceneGraph,
  type ScreenModel
} from '@open-pencil/scene-graph'

import { getLazyFigImportContext } from '#core/kiwi/fig/lazy-import'

const OPEN_PENCIL_KEY = 'openPencil'

export interface ParsedFigMetadata {
  metadata: Record<string, unknown>
  screenModel: ScreenModel
  diagnostics: string[]
  hasOpaqueScreenModel: boolean
}

function mapScreenModelNodeIds(
  screenModel: ScreenModel,
  mapNodeId: (nodeId: string) => string
): void {
  for (const screen of screenModel.screens) {
    screen.frameIds = screen.frameIds.map(mapNodeId)
    if (screen.defaultFrameId) screen.defaultFrameId = mapNodeId(screen.defaultFrameId)
    for (const state of screen.states) {
      if (state.frameId) state.frameId = mapNodeId(state.frameId)
    }
  }
  for (const interaction of screenModel.interactions) {
    interaction.sourceNodeId = mapNodeId(interaction.sourceNodeId)
    if (interaction.action.type === 'setComponentVariant') {
      interaction.action.componentInstanceId = mapNodeId(interaction.action.componentInstanceId)
      interaction.action.targetVariantId = mapNodeId(interaction.action.targetVariantId)
    }
  }
  for (const binding of screenModel.codeBindings) {
    binding.designNodeId = mapNodeId(binding.designNodeId)
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function parseFigMetadata(metaJSON: string | null, graph?: SceneGraph): ParsedFigMetadata {
  if (!metaJSON)
    return {
      metadata: {},
      screenModel: createEmptyScreenModel(),
      diagnostics: [],
      hasOpaqueScreenModel: false
    }

  let parsed: unknown
  try {
    parsed = JSON.parse(metaJSON)
  } catch {
    return {
      metadata: {},
      screenModel: createEmptyScreenModel(),
      diagnostics: ['FIG meta.json is invalid JSON.'],
      hasOpaqueScreenModel: false
    }
  }
  if (!isRecord(parsed)) {
    return {
      metadata: {},
      screenModel: createEmptyScreenModel(),
      diagnostics: ['FIG meta.json must contain an object.'],
      hasOpaqueScreenModel: false
    }
  }

  const envelope = parsed[OPEN_PENCIL_KEY]
  if (envelope === undefined) {
    return {
      metadata: parsed,
      screenModel: createEmptyScreenModel(),
      diagnostics: [],
      hasOpaqueScreenModel: false
    }
  }
  if (!isRecord(envelope) || envelope.version !== 1) {
    return {
      metadata: parsed,
      screenModel: createEmptyScreenModel(),
      diagnostics: ['OpenPencil FIG metadata version is not supported.'],
      hasOpaqueScreenModel: true
    }
  }

  const migratedModel = migrateScreenModel(envelope.screenModel)
  const issues = migratedModel ? validateScreenModel(migratedModel) : []
  if (issues.length > 0 || !migratedModel) {
    return {
      metadata: parsed,
      screenModel: createEmptyScreenModel(),
      diagnostics:
        issues.length > 0 ? issues.map((issue) => issue.message) : ['Screen model is invalid.'],
      hasOpaqueScreenModel: true
    }
  }
  const screenModel = remapScreenModelNodeIds(migratedModel, graph)
  const lazyImport = graph ? getLazyFigImportContext(graph) : undefined
  const referenceIssues = graph && !lazyImport ? validateScreenModel(screenModel, graph) : []
  if (referenceIssues.length > 0) {
    return {
      metadata: parsed,
      screenModel: createEmptyScreenModel(),
      diagnostics: referenceIssues.map((issue) => issue.message),
      hasOpaqueScreenModel: true
    }
  }
  return {
    metadata: parsed,
    screenModel,
    diagnostics: [],
    hasOpaqueScreenModel: false
  }
}

function remapScreenModelNodeIds(value: ScreenModel, graph?: SceneGraph): ScreenModel {
  if (!graph) return structuredClone(value)
  const sourceIdToNodeId = new Map<string, string>()
  for (const node of graph.getAllNodes()) {
    if (node.source.id) sourceIdToNodeId.set(node.source.id, node.id)
  }
  const lazyGuidToNodeId = getLazyFigImportContext(graph)?.guidToNodeId
  const mapNodeId = (nodeId: string) =>
    sourceIdToNodeId.get(nodeId) ??
    lazyGuidToNodeId?.get(nodeId) ??
    graph.getNode(nodeId)?.id ??
    nodeId
  const screenModel = structuredClone(value)
  mapScreenModelNodeIds(screenModel, mapNodeId)
  return screenModel
}

export function createFigMetadataJSON(
  graph: SceneGraph,
  mapNodeId: (nodeId: string) => string = (nodeId) => nodeId
): string {
  const existing = graph.figMetadata
  const existingEnvelope = existing[OPEN_PENCIL_KEY]
  if (existingEnvelope !== undefined && !isSupportedOpenPencilEnvelope(existingEnvelope, graph)) {
    return JSON.stringify(existing)
  }
  const screenModel = structuredClone(graph.screenModel)
  mapScreenModelNodeIds(screenModel, mapNodeId)
  const envelope = {
    ...existing,
    version: typeof existing.version === 'number' ? existing.version : 1,
    app: typeof existing.app === 'string' ? existing.app : 'OpenPencil',
    createdAt:
      typeof existing.createdAt === 'string' ? existing.createdAt : new Date().toISOString(),
    [OPEN_PENCIL_KEY]: { version: 1, screenModel }
  }
  return JSON.stringify(envelope)
}

function isSupportedOpenPencilEnvelope(value: unknown, graph: SceneGraph): boolean {
  const screenModel =
    isRecord(value) && value.version === 1 ? migrateScreenModel(value.screenModel) : null
  if (!screenModel || validateScreenModel(screenModel).length > 0) {
    return false
  }
  const model = remapScreenModelNodeIds(screenModel, graph)
  return !!getLazyFigImportContext(graph) || validateScreenModel(model, graph).length === 0
}
