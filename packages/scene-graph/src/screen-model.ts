import type { SceneGraph } from './index'
import type { SceneNode } from './types'

export const SCREEN_MODEL_VERSION = 3 as const

export interface ScreenState {
  id: string
  name: string
  /** Optional visual frame used when this state is selected in the prototype. */
  frameId?: string
}

export interface ScreenAppBinding {
  route?: string
  sourceFile?: string
  symbol?: string
}

/** Stable mapping from one design node to its source and rendered application target. */
export interface AppCodeBinding {
  designNodeId: string
  sourceFile: string
  symbol?: string
  runtimeSelector?: string
}

export interface Screen {
  id: string
  name: string
  route: string | null
  /** Frames are ordered; the first valid frame is the default when defaultFrameId is null. */
  frameIds: string[]
  defaultFrameId: string | null
  states: ScreenState[]
  appBinding?: ScreenAppBinding
}

export interface ScreenTransitionIntent {
  type: 'transition'
  preset: 'instant' | 'dissolve' | 'move'
  durationMs: number
}

export type InteractionAction =
  | { type: 'navigate'; targetScreenId: string }
  | { type: 'setScreenState'; targetScreenId: string; targetStateId: string }
  | {
      type: 'setComponentVariant'
      componentInstanceId: string
      targetVariantId: string
    }
  | { type: 'openOverlay'; targetScreenId: string }
  | { type: 'closeOverlay' }
  | { type: 'back' }

export interface ScreenInteraction {
  id: string
  sourceNodeId: string
  trigger: { type: 'click' }
  action: InteractionAction
  motion?: ScreenTransitionIntent
}

export interface ScreenModel {
  version: typeof SCREEN_MODEL_VERSION
  entryScreenId: string | null
  screens: Screen[]
  interactions: ScreenInteraction[]
  codeBindings: AppCodeBinding[]
}

export interface ScreenModelReferenceTombstones {
  stateIds: ReadonlySet<string>
  interactionIds: ReadonlySet<string>
  frameMembershipIds?: ReadonlySet<string>
  restoredStateIds?: ReadonlySet<string>
  restoredInteractionIds?: ReadonlySet<string>
  restoredFrameMembershipIds?: ReadonlySet<string>
  defaultFrames?: ReadonlyMap<
    string,
    readonly { removedDefaultId: string; fallbackDefaultId: string | null }[]
  >
  defaultFrameConflicts?: ReadonlySet<string>
}

export type ScreenModelIssueCode =
  | 'invalid-model'
  | 'unsupported-version'
  | 'duplicate-screen-id'
  | 'duplicate-state-id'
  | 'duplicate-interaction-id'
  | 'duplicate-interaction-source'
  | 'empty-id'
  | 'missing-entry-screen'
  | 'missing-frame'
  | 'invalid-frame'
  | 'frame-owned-by-multiple-screens'
  | 'invalid-default-frame'
  | 'invalid-state-frame'
  | 'missing-interaction-source'
  | 'missing-interaction-target'
  | 'missing-interaction-state'
  | 'missing-variant-instance'
  | 'invalid-variant-instance'
  | 'missing-target-variant'
  | 'invalid-target-variant'
  | 'variant-source-outside-instance'
  | 'invalid-motion'
  | 'duplicate-code-binding'
  | 'missing-code-binding-node'

export interface ScreenModelIssue {
  code: ScreenModelIssueCode
  message: string
  objectId?: string
}

/** Merge references for explicitly restored nodes without replacing concurrent model edits. */
export function restoreScreenModelReferences(
  current: ScreenModel,
  snapshot: ScreenModel,
  restoredNodeIds: ReadonlySet<string>,
  tombstones?: ScreenModelReferenceTombstones,
  graph?: Pick<SceneGraph, 'getNode'>
): ScreenModel {
  const restored = structuredClone(current)
  const restoredStateIds = restoreScreenStates(restored, snapshot, restoredNodeIds, tombstones)
  restoreScreenInteractions(
    restored,
    snapshot,
    restoredNodeIds,
    restoredStateIds,
    tombstones,
    graph
  )
  restoreCodeBindings(restored, snapshot, restoredNodeIds)
  return restored
}

function restoreScreenStates(
  restored: ScreenModel,
  snapshot: ScreenModel,
  restoredNodeIds: ReadonlySet<string>,
  tombstones?: ScreenModelReferenceTombstones
): Set<string> {
  const restoredStateIds = new Set<string>()
  for (const screen of restored.screens) {
    const previous = snapshot.screens.find((candidate) => candidate.id === screen.id)
    if (!previous) continue
    restoreScreenFrames(screen, previous, restored, restoredNodeIds, tombstones)
    restoreScreenStateEntries(
      screen,
      previous,
      restored,
      restoredNodeIds,
      tombstones,
      restoredStateIds
    )
  }
  return restoredStateIds
}

function restoreScreenFrames(
  screen: Screen,
  previous: Screen,
  restored: ScreenModel,
  restoredNodeIds: ReadonlySet<string>,
  tombstones?: ScreenModelReferenceTombstones
): void {
  const missingFrames = previous.frameIds.filter(
    (frameId) =>
      restoredNodeIds.has(frameId) &&
      !screen.frameIds.includes(frameId) &&
      !restored.screens.some(
        (candidate) => candidate.id !== screen.id && candidate.frameIds.includes(frameId)
      )
  )
  for (const frameId of missingFrames) {
    const targetIndex = previous.frameIds.indexOf(frameId)
    const insertAt = previous.frameIds
      .slice(0, targetIndex)
      .filter((id) => screen.frameIds.includes(id)).length
    screen.frameIds.splice(insertAt, 0, frameId)
  }
  if (!previous.defaultFrameId || !restoredNodeIds.has(previous.defaultFrameId)) return
  if (!screen.frameIds.includes(previous.defaultFrameId)) return
  const latest = tombstones?.defaultFrames?.get(screen.id)?.at(-1)
  const canRestoreEmptyDefault =
    screen.defaultFrameId === null && !tombstones?.defaultFrameConflicts?.has(screen.id)
  const canRestoreRemovedDefault =
    latest?.removedDefaultId === previous.defaultFrameId &&
    screen.defaultFrameId === latest.fallbackDefaultId
  if (canRestoreEmptyDefault || canRestoreRemovedDefault) {
    screen.defaultFrameId = previous.defaultFrameId
  }
}

function restoreScreenStateEntries(
  screen: Screen,
  previous: Screen,
  restored: ScreenModel,
  restoredNodeIds: ReadonlySet<string>,
  tombstones: ScreenModelReferenceTombstones | undefined,
  restoredStateIds: Set<string>
): void {
  for (const state of previous.states) {
    if (
      !state.frameId ||
      !restoredNodeIds.has(state.frameId) ||
      tombstones?.stateIds.has(state.id)
    ) {
      continue
    }
    if (!screen.frameIds.includes(state.frameId) || hasScreenState(restored, state.id)) continue
    screen.states.push(structuredClone(state))
    restoredStateIds.add(state.id)
  }
}

function hasScreenState(model: ScreenModel, stateId: string): boolean {
  return model.screens.some((candidate) =>
    candidate.states.some((existing) => existing.id === stateId)
  )
}

function restoreScreenInteractions(
  restored: ScreenModel,
  snapshot: ScreenModel,
  restoredNodeIds: ReadonlySet<string>,
  restoredStateIds: ReadonlySet<string>,
  tombstones?: ScreenModelReferenceTombstones,
  graph?: Pick<SceneGraph, 'getNode'>
): void {
  for (const interaction of snapshot.interactions) {
    if (
      canRestoreInteraction(
        interaction,
        restored,
        restoredNodeIds,
        restoredStateIds,
        tombstones,
        graph
      )
    ) {
      restored.interactions.push(structuredClone(interaction))
    }
  }
}

function isVariantSwapValid(
  action: Extract<ScreenInteraction['action'], { type: 'setComponentVariant' }>,
  graph: Pick<SceneGraph, 'getNode'> | undefined
): boolean {
  const instance = graph?.getNode(action.componentInstanceId)
  const target = graph?.getNode(action.targetVariantId)
  const component = instance?.componentId ? graph?.getNode(instance.componentId) : undefined
  const componentSet = component?.parentId ? graph?.getNode(component.parentId) : undefined
  return (
    instance?.type === 'INSTANCE' &&
    component?.type === 'COMPONENT' &&
    target?.type === 'COMPONENT' &&
    componentSet?.type === 'COMPONENT_SET' &&
    target.parentId === componentSet.id &&
    componentSet.childIds.includes(component.id) &&
    componentSet.childIds.includes(target.id)
  )
}

/** Whether every screen and state named by the action exists in the restored model. */
function hasActionTargets(action: ScreenInteraction['action'], restored: ScreenModel): boolean {
  const targetScreenId = 'targetScreenId' in action ? action.targetScreenId : undefined
  const targetScreen = restored.screens.find((screen) => screen.id === targetScreenId)
  if (targetScreenId && !targetScreen) return false
  if (action.type !== 'setScreenState') return true
  return Boolean(targetScreen?.states.some((state) => state.id === action.targetStateId))
}

/** Whether restoring these nodes or states brings back something the interaction needs. */
function restorationTrigger(
  { action, sourceNodeId }: ScreenInteraction,
  restoredNodeIds: ReadonlySet<string>,
  restoredStateIds: ReadonlySet<string>
): { source: boolean; state: boolean; variant: boolean } {
  return {
    source: restoredNodeIds.has(sourceNodeId),
    state: action.type === 'setScreenState' && restoredStateIds.has(action.targetStateId),
    variant:
      action.type === 'setComponentVariant' &&
      (restoredNodeIds.has(action.componentInstanceId) ||
        restoredNodeIds.has(action.targetVariantId))
  }
}

function canRestoreInteraction(
  interaction: ScreenInteraction,
  restored: ScreenModel,
  restoredNodeIds: ReadonlySet<string>,
  restoredStateIds: ReadonlySet<string>,
  tombstones?: ScreenModelReferenceTombstones,
  graph?: Pick<SceneGraph, 'getNode'>
): boolean {
  const { id, sourceNodeId, action } = interaction
  const trigger = restorationTrigger(interaction, restoredNodeIds, restoredStateIds)
  if (tombstones?.interactionIds.has(id) && !trigger.variant) return false
  if (!trigger.source && !trigger.state && !trigger.variant) return false
  const taken = restored.interactions.some(
    (candidate) => candidate.id === id || candidate.sourceNodeId === sourceNodeId
  )
  if (taken) return false
  if (graph && !trigger.source && !graph.getNode(sourceNodeId)) return false
  if (!hasActionTargets(action, restored)) return false
  if (action.type !== 'setComponentVariant') return true
  if (!isVariantSwapValid(action, graph)) return false
  return (
    trigger.source ||
    graph === undefined ||
    isNodeInSubtree(graph, action.componentInstanceId, sourceNodeId)
  )
}

function restoreCodeBindings(
  restored: ScreenModel,
  snapshot: ScreenModel,
  restoredNodeIds: ReadonlySet<string>
): void {
  for (const binding of snapshot.codeBindings) {
    if (!restoredNodeIds.has(binding.designNodeId)) continue
    if (
      restored.codeBindings.some((candidate) => candidate.designNodeId === binding.designNodeId)
    ) {
      continue
    }
    restored.codeBindings.push(structuredClone(binding))
  }
}

export function createEmptyScreenModel(): ScreenModel {
  return {
    version: SCREEN_MODEL_VERSION,
    entryScreenId: null,
    screens: [],
    interactions: [],
    codeBindings: []
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function isScreenState(value: unknown): value is ScreenState {
  return (
    isRecord(value) &&
    isNonEmptyString(value.id) &&
    typeof value.name === 'string' &&
    (value.frameId === undefined || isNonEmptyString(value.frameId))
  )
}

/** Validate a single persisted Screen record before combining it with a room model. */
export function isScreen(value: unknown): value is Screen {
  if (
    !isRecord(value) ||
    !isNonEmptyString(value.id) ||
    typeof value.name !== 'string' ||
    (value.route !== null && typeof value.route !== 'string') ||
    !Array.isArray(value.frameIds) ||
    !value.frameIds.every(isNonEmptyString) ||
    (value.defaultFrameId !== null && !isNonEmptyString(value.defaultFrameId)) ||
    !Array.isArray(value.states) ||
    !value.states.every(isScreenState)
  ) {
    return false
  }

  if (value.appBinding !== undefined) {
    if (!isRecord(value.appBinding)) return false
    const allowedBindingKeys = new Set(['route', 'sourceFile', 'symbol'])
    if (
      Object.entries(value.appBinding).some(
        ([key, entry]) =>
          !allowedBindingKeys.has(key) || (entry !== undefined && typeof entry !== 'string')
      )
    ) {
      return false
    }
  }
  return true
}

function isAction(value: unknown): value is InteractionAction {
  if (!isRecord(value) || typeof value.type !== 'string') return false
  switch (value.type) {
    case 'navigate':
    case 'openOverlay':
      return isNonEmptyString(value.targetScreenId)
    case 'setScreenState':
      return isNonEmptyString(value.targetScreenId) && isNonEmptyString(value.targetStateId)
    case 'setComponentVariant':
      return isNonEmptyString(value.componentInstanceId) && isNonEmptyString(value.targetVariantId)
    case 'closeOverlay':
    case 'back':
      return true
    default:
      return false
  }
}

function isScreenTransitionIntent(value: unknown): value is ScreenTransitionIntent {
  return (
    isRecord(value) &&
    value.type === 'transition' &&
    (value.preset === 'instant' || value.preset === 'dissolve' || value.preset === 'move') &&
    typeof value.durationMs === 'number' &&
    Number.isFinite(value.durationMs) &&
    value.durationMs >= 0 &&
    value.durationMs <= 10000
  )
}

function isInteraction(value: unknown): value is ScreenInteraction {
  return (
    isRecord(value) &&
    isNonEmptyString(value.id) &&
    isNonEmptyString(value.sourceNodeId) &&
    isRecord(value.trigger) &&
    value.trigger.type === 'click' &&
    isAction(value.action) &&
    (value.motion === undefined || isScreenTransitionIntent(value.motion))
  )
}

function isAppCodeBinding(value: unknown): value is AppCodeBinding {
  const allowedKeys = new Set(['designNodeId', 'sourceFile', 'symbol', 'runtimeSelector'])
  return (
    isRecord(value) &&
    Object.keys(value).every((key) => allowedKeys.has(key)) &&
    isNonEmptyString(value.designNodeId) &&
    isNonEmptyString(value.sourceFile) &&
    (value.symbol === undefined || typeof value.symbol === 'string') &&
    (value.runtimeSelector === undefined || typeof value.runtimeSelector === 'string')
  )
}

/** Upgrade the persisted v1 model without inferring bindings from node names. */
export function migrateScreenModel(value: unknown): ScreenModel | null {
  if (!isRecord(value)) return null
  // Version 2 has the same shape and only needs its version number raised.
  if (isScreenModelShape(value, SCREEN_MODEL_VERSION) || isScreenModelShape(value, 2)) {
    return { ...structuredClone(value), version: SCREEN_MODEL_VERSION }
  }
  if (
    value.version === 1 &&
    (value.entryScreenId === null || isNonEmptyString(value.entryScreenId)) &&
    Array.isArray(value.screens) &&
    Array.isArray(value.interactions)
  ) {
    return {
      version: SCREEN_MODEL_VERSION,
      entryScreenId: value.entryScreenId,
      screens: structuredClone(value.screens) as Screen[],
      interactions: structuredClone(value.interactions) as ScreenInteraction[],
      codeBindings: []
    }
  }
  return null
}

function isScreenModelShape(
  value: Record<string, unknown>,
  version: number
): value is Record<string, unknown> & Omit<ScreenModel, 'version'> {
  return (
    value.version === version &&
    (value.entryScreenId === null || isNonEmptyString(value.entryScreenId)) &&
    Array.isArray(value.screens) &&
    value.screens.every(isScreen) &&
    Array.isArray(value.interactions) &&
    value.interactions.every(isInteraction) &&
    Array.isArray(value.codeBindings) &&
    value.codeBindings.every(isAppCodeBinding)
  )
}

/** Validate schema and references without mutating the document. */
export function validateScreenModel(
  value: unknown,
  graph?: Pick<SceneGraph, 'getNode' | 'getPages'>
): ScreenModelIssue[] {
  if (
    !isRecord(value) ||
    value.version !== SCREEN_MODEL_VERSION ||
    (value.entryScreenId !== null && !isNonEmptyString(value.entryScreenId)) ||
    !Array.isArray(value.screens) ||
    !Array.isArray(value.interactions) ||
    !Array.isArray(value.codeBindings)
  ) {
    const code =
      isRecord(value) && value.version !== SCREEN_MODEL_VERSION
        ? 'unsupported-version'
        : 'invalid-model'
    return [
      {
        code,
        message: `Invalid Screen model (expected version ${SCREEN_MODEL_VERSION}).`
      }
    ]
  }

  const issues: ScreenModelIssue[] = []
  const screens = value.screens.filter(isScreen)
  const interactions = value.interactions.filter(isInteraction)
  const codeBindings = value.codeBindings.filter(isAppCodeBinding)
  const validScreens = new Set(screens.map((screen) => screen.id))
  const statesByScreen = new Map(
    screens.map((screen) => [screen.id, new Set(screen.states.map((state) => state.id))])
  )

  if (
    screens.length !== value.screens.length ||
    interactions.length !== value.interactions.length ||
    codeBindings.length !== value.codeBindings.length
  ) {
    issues.push({
      code: 'invalid-model',
      message: 'One or more Screen model entries are malformed.'
    })
  }

  validateScreens(screens, graph, issues)
  if (typeof value.entryScreenId === 'string' && !validScreens.has(value.entryScreenId)) {
    issues.push({
      code: 'missing-entry-screen',
      message: 'Entry Screen does not exist.',
      objectId: value.entryScreenId
    })
  }
  validateInteractions(interactions, validScreens, statesByScreen, graph, issues)
  validateCodeBindings(codeBindings, graph, issues)
  return issues
}

function validateScreens(
  screens: Screen[],
  graph: Pick<SceneGraph, 'getNode' | 'getPages'> | undefined,
  issues: ScreenModelIssue[]
): void {
  const screenIds = new Set<string>()
  const stateIds = new Set<string>()
  const frameOwners = new Map<string, string>()
  for (const screen of screens) {
    if (screenIds.has(screen.id)) {
      issues.push({
        code: 'duplicate-screen-id',
        message: 'Screen IDs must be unique.',
        objectId: screen.id
      })
    }
    screenIds.add(screen.id)

    for (const frameId of screen.frameIds) {
      const owner = frameOwners.get(frameId)
      if (owner) {
        issues.push({
          code: 'frame-owned-by-multiple-screens',
          message: `Frame ${frameId} belongs to more than one Screen.`,
          objectId: screen.id
        })
      } else {
        frameOwners.set(frameId, screen.id)
      }
      if (graph) {
        const frame = graph.getNode(frameId)
        if (!frame) {
          issues.push({
            code: 'missing-frame',
            message: `Frame ${frameId} does not exist.`,
            objectId: screen.id
          })
        } else if (!isRootPageFrame(frame, graph.getPages())) {
          issues.push({
            code: 'invalid-frame',
            message: `Node ${frameId} is not a root frame on a page.`,
            objectId: screen.id
          })
        }
      }
    }

    if (screen.defaultFrameId !== null && !screen.frameIds.includes(screen.defaultFrameId)) {
      issues.push({
        code: 'invalid-default-frame',
        message: 'Default frame must belong to its Screen.',
        objectId: screen.id
      })
    }
    for (const state of screen.states) {
      if (stateIds.has(state.id)) {
        issues.push({
          code: 'duplicate-state-id',
          message: 'State IDs must be unique.',
          objectId: state.id
        })
      }
      stateIds.add(state.id)
      if (state.frameId && !screen.frameIds.includes(state.frameId)) {
        issues.push({
          code: 'invalid-state-frame',
          message: 'State frame must belong to its Screen.',
          objectId: state.id
        })
      }
    }
  }
}

function validateInteractions(
  interactions: ScreenInteraction[],
  validScreens: Set<string>,
  statesByScreen: Map<string, Set<string>>,
  graph: Pick<SceneGraph, 'getNode' | 'getPages'> | undefined,
  issues: ScreenModelIssue[]
): void {
  const interactionIds = new Set<string>()
  const interactionSources = new Set<string>()
  for (const interaction of interactions) {
    if (interactionIds.has(interaction.id)) {
      issues.push({
        code: 'duplicate-interaction-id',
        message: 'Interaction IDs must be unique.',
        objectId: interaction.id
      })
    }
    interactionIds.add(interaction.id)
    if (interactionSources.has(interaction.sourceNodeId)) {
      issues.push({
        code: 'duplicate-interaction-source',
        message: 'A node can have only one click interaction in Screen model V1.',
        objectId: interaction.sourceNodeId
      })
    }
    interactionSources.add(interaction.sourceNodeId)
    if (graph && !graph.getNode(interaction.sourceNodeId)) {
      issues.push({
        code: 'missing-interaction-source',
        message: 'Interaction source node does not exist.',
        objectId: interaction.id
      })
    }
    if (
      'targetScreenId' in interaction.action &&
      !validScreens.has(interaction.action.targetScreenId)
    ) {
      issues.push({
        code: 'missing-interaction-target',
        message: 'Interaction target Screen does not exist.',
        objectId: interaction.id
      })
    }
    if (
      interaction.action.type === 'setScreenState' &&
      !statesByScreen.get(interaction.action.targetScreenId)?.has(interaction.action.targetStateId)
    ) {
      issues.push({
        code: 'missing-interaction-state',
        message: 'Interaction target state does not exist on its target Screen.',
        objectId: interaction.id
      })
    }
    if (interaction.action.type === 'setComponentVariant' && graph) {
      validateComponentVariantInteraction(interaction, graph, issues)
    }
    if (interaction.motion && !isScreenTransitionIntent(interaction.motion)) {
      issues.push({
        code: 'invalid-motion',
        message: 'Motion intent is invalid.',
        objectId: interaction.id
      })
    }
  }
}

function validateComponentVariantInteraction(
  interaction: ScreenInteraction,
  graph: Pick<SceneGraph, 'getNode'>,
  issues: ScreenModelIssue[]
): void {
  if (interaction.action.type !== 'setComponentVariant') return
  const { componentInstanceId, targetVariantId } = interaction.action
  const instance = graph.getNode(componentInstanceId)
  if (!instance) {
    issues.push({
      code: 'missing-variant-instance',
      message: 'Variant interaction instance does not exist.',
      objectId: interaction.id
    })
    return
  }
  if (instance.type !== 'INSTANCE' || !instance.componentId) {
    issues.push({
      code: 'invalid-variant-instance',
      message: 'Variant interaction target must be an attached component instance.',
      objectId: interaction.id
    })
    return
  }
  if (!isNodeInSubtree(graph, componentInstanceId, interaction.sourceNodeId)) {
    issues.push({
      code: 'variant-source-outside-instance',
      message: 'Variant interaction source must be inside its target instance.',
      objectId: interaction.id
    })
  }

  const currentComponent = graph.getNode(instance.componentId)
  const targetVariant = graph.getNode(targetVariantId)
  if (!targetVariant) {
    issues.push({
      code: 'missing-target-variant',
      message: 'Target component variant does not exist.',
      objectId: interaction.id
    })
    return
  }
  const componentSet = currentComponent?.parentId
    ? graph.getNode(currentComponent.parentId)
    : undefined
  const targetSet = targetVariant.parentId ? graph.getNode(targetVariant.parentId) : undefined
  const validComponentSet =
    currentComponent?.type === 'COMPONENT' &&
    targetVariant.type === 'COMPONENT' &&
    componentSet?.type === 'COMPONENT_SET' &&
    targetSet?.id === componentSet.id &&
    componentSet.childIds.includes(currentComponent.id) &&
    componentSet.childIds.includes(targetVariant.id)
  if (!validComponentSet) {
    issues.push({
      code: 'invalid-target-variant',
      message: 'Target variant must be a component in the instance’s current component set.',
      objectId: interaction.id
    })
  }
}

function isNodeInSubtree(
  graph: Pick<SceneGraph, 'getNode'>,
  rootId: string,
  targetId: string
): boolean {
  const pending = [rootId]
  const visited = new Set<string>()
  while (pending.length > 0) {
    const currentId = pending.pop()
    if (!currentId || visited.has(currentId)) continue
    if (currentId === targetId) return true
    visited.add(currentId)
    pending.push(...(graph.getNode(currentId)?.childIds ?? []))
  }
  return false
}

function validateCodeBindings(
  codeBindings: AppCodeBinding[],
  graph: Pick<SceneGraph, 'getNode' | 'getPages'> | undefined,
  issues: ScreenModelIssue[]
): void {
  const codeBindingNodes = new Set<string>()
  for (const binding of codeBindings) {
    if (codeBindingNodes.has(binding.designNodeId)) {
      issues.push({
        code: 'duplicate-code-binding',
        message: 'A design node can have only one application code binding.',
        objectId: binding.designNodeId
      })
    }
    codeBindingNodes.add(binding.designNodeId)
    if (graph && !graph.getNode(binding.designNodeId)) {
      issues.push({
        code: 'missing-code-binding-node',
        message: `Code binding node ${binding.designNodeId} does not exist.`,
        objectId: binding.designNodeId
      })
    }
  }
}

function isRootPageFrame(node: SceneNode, pages: readonly SceneNode[]): boolean {
  return node.type === 'FRAME' && pages.some((page) => page.id === node.parentId)
}

/** Order a Screen's frames by their visual order in the document, retaining unresolved IDs last. */
export function getScreenFrameIdsInDocumentOrder(
  screen: Screen,
  graph: Pick<SceneGraph, 'getNode' | 'getPages'>
): string[] {
  const owned = new Set(screen.frameIds)
  const ordered: string[] = []
  for (const page of graph.getPages()) {
    for (const frameId of page.childIds) {
      if (owned.delete(frameId)) ordered.push(frameId)
    }
  }
  for (const frameId of screen.frameIds) {
    if (owned.delete(frameId)) ordered.push(frameId)
  }
  return ordered
}

/** Resolve the configured default, then the earliest associated frame in document order. */
export function resolveScreenDefaultFrame(
  screen: Screen,
  graph: Pick<SceneGraph, 'getNode' | 'getPages'>,
  visibleOnly = false
): SceneNode | null {
  const frameIds = screen.defaultFrameId
    ? [
        screen.defaultFrameId,
        ...getScreenFrameIdsInDocumentOrder(screen, graph).filter(
          (id) => id !== screen.defaultFrameId
        )
      ]
    : getScreenFrameIdsInDocumentOrder(screen, graph)
  const pages = graph.getPages()
  for (const frameId of frameIds) {
    const frame = graph.getNode(frameId)
    if (frame?.type === 'FRAME' && (!visibleOnly || frame.visible) && isRootPageFrame(frame, pages))
      return frame
  }
  return null
}

export function resolveEntryScreen(
  model: ScreenModel,
  graph: Pick<SceneGraph, 'getNode' | 'getPages'>
): { screen: Screen | null; frame: SceneNode | null } {
  if (model.entryScreenId) {
    const screen = model.screens.find((candidate) => candidate.id === model.entryScreenId) ?? null
    return {
      screen,
      frame: screen ? resolveScreenDefaultFrame(screen, graph, true) : null
    }
  }

  for (const screen of model.screens) {
    const frame = resolveScreenDefaultFrame(screen, graph, true)
    if (frame) return { screen, frame }
  }
  return { screen: null, frame: null }
}
