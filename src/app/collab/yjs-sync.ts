import * as Y from 'yjs'

import {
  getScreenFrameIdsInDocumentOrder,
  isScreen,
  migrateScreenModel,
  validateScreenModel,
  type SceneGraph,
  type ScreenModel,
  type Variable,
  type VariableCollection
} from '@open-pencil/scene-graph'

import { decodeNodeFromYjs, syncEncodedNodeToYMap } from '@/app/collab/node-codec'
import type { EditorStore } from '@/app/editor/active-store'

type YNodes = Y.Map<Y.Map<unknown>>
type YImages = Y.Map<Uint8Array>
type YVariables = Y.Map<unknown>
type YCollections = Y.Map<unknown>

type GraphBindingOptions = {
  store: EditorStore
  getYdoc: () => Y.Doc | null
  getYnodes: () => YNodes | null
  getYscreenModel?: () => Y.Map<unknown> | null
  getSuppressGraphSync: () => boolean
  setSuppressYjsEvents: (value: boolean) => void
  syncNodeToYjs: (nodeId: string) => void
  restoreNodeToYjs?: (nodeId: string) => void
  syncScreenModelToYjs?: () => void
}

type YjsObserverOptions = {
  store: EditorStore
  ynodes: Y.Map<Y.Map<unknown>>
  yimages: Y.Map<Uint8Array>
  yvariables?: YVariables
  ycollections?: YCollections
  yscreenModel?: Y.Map<unknown>
  getSuppressYjsEvents: () => boolean
  setSuppressYjsEvents: (value: boolean) => void
  setSuppressGraphSync: (value: boolean) => void
  applyYjsToGraph: (events: Y.YEvent<Y.Map<unknown>>[]) => void
}

type YjsGraphSyncOptions = {
  getStore: () => EditorStore
  getYdoc: () => Y.Doc | null
  getYnodes: () => YNodes | null
  getYimages: () => YImages | null
  getYvariables: () => YVariables | null
  getYcollections: () => YCollections | null
  getYscreenModel?: () => Y.Map<unknown> | null
  setSuppressYjsEvents: (value: boolean) => void
}

function logCollabSyncError(context: string, error: unknown) {
  console.error(`[Collab] ${context}:`, error)
}

export function bindCollabGraphEvents({
  store,
  getYdoc,
  getYnodes,
  getYscreenModel,
  getSuppressGraphSync,
  setSuppressYjsEvents,
  syncNodeToYjs,
  restoreNodeToYjs,
  syncScreenModelToYjs
}: GraphBindingOptions) {
  function onGraphMutation(nodeId: string) {
    if (!getSuppressGraphSync() && getYdoc() && getYnodes()) {
      syncNodeToYjs(nodeId)
    }
  }

  const unbinds = [
    store.onEditorEvent('node:updated', (id) => onGraphMutation(id)),
    store.onEditorEvent('node:created', (node) => onGraphMutation(node.id)),
    store.onEditorEvent('node:restored', (node) => {
      if (!getSuppressGraphSync() && getYdoc() && getYnodes()) {
        ;(restoreNodeToYjs ?? syncNodeToYjs)(node.id)
      }
    }),
    store.onEditorEvent('node:reparented', (nodeId) => onGraphMutation(nodeId)),
    store.onEditorEvent('node:reordered', (nodeId) => onGraphMutation(nodeId)),
    store.onEditorEvent('node:deleted', (id) => {
      const ydoc = getYdoc()
      const ynodes = getYnodes()
      const yscreenModel = getYscreenModel?.()
      if (!getSuppressGraphSync() && ydoc && ynodes) {
        setSuppressYjsEvents(true)
        try {
          ydoc.transact(() => {
            ynodes.delete(id)
            if (yscreenModel) getNestedMap(yscreenModel, 'deletedNodeIds').set(id, true)
          })
        } catch (error) {
          logCollabSyncError('Failed to delete synced node', error)
        } finally {
          setSuppressYjsEvents(false)
        }
      }
    })
  ]
  const unbindScreenModel = store.graph.onNodeEvents({
    screenModelUpdated: () => {
      if (!getSuppressGraphSync()) syncScreenModelToYjs?.()
    }
  })
  return () => {
    for (const unbind of unbinds) unbind()
    unbindScreenModel()
  }
}

export function registerYjsObservers({
  store,
  ynodes,
  yimages,
  yvariables,
  ycollections,
  yscreenModel,
  getSuppressYjsEvents,
  setSuppressYjsEvents,
  setSuppressGraphSync,
  applyYjsToGraph
}: YjsObserverOptions) {
  ynodes.observeDeep((events) => {
    if (getSuppressYjsEvents()) return
    setSuppressGraphSync(true)
    try {
      const remotelyDeletedNodeIds = events.flatMap((event) => {
        if (event.target !== ynodes) return []
        return [...event.changes.keys]
          .filter(([, change]) => change.action === 'delete')
          .map(([id]) => id)
      })
      if (yscreenModel && remotelyDeletedNodeIds.length > 0) {
        setSuppressYjsEvents(true)
        try {
          yscreenModel.doc?.transact(() => {
            const deletedNodeIds = getNestedMap(yscreenModel, 'deletedNodeIds')
            for (const id of remotelyDeletedNodeIds) deletedNodeIds.set(id, true)
          })
        } finally {
          setSuppressYjsEvents(false)
        }
      }
      applyYjsToGraph(events)
      const resetVersion = yscreenModel?.get('metadataResetVersion')
      if (
        typeof resetVersion === 'number' &&
        resetVersion > store.graph.screenModelMetadataResetVersion
      ) {
        store.graph.resetScreenModelMetadataEnvelope(resetVersion)
      }
      const normalized = yscreenModel
        ? readAndNormalizeScreenModel(yscreenModel, getDeletedNodeIds(yscreenModel), store.graph)
        : null
      if (yscreenModel) {
        store.graph.mergeScreenModelReferenceTombstones(
          getReferenceTombstoneIds(yscreenModel, 'deletedStateIds'),
          getReferenceTombstoneIds(yscreenModel, 'deletedInteractionIds'),
          getReferenceTombstoneIds(yscreenModel, 'deletedFrameMembershipIds')
        )
      }
      if (normalized && JSON.stringify(normalized) !== JSON.stringify(store.graph.screenModel)) {
        store.graph.setScreenModel(normalized, {
          recordReferenceDeletions: false
        })
      }
      if (yscreenModel) {
        setSuppressYjsEvents(true)
        try {
          yscreenModel.doc?.transact(() =>
            writeScreenModelToYjs(
              yscreenModel,
              store.graph.screenModel,
              store.graph.screenModelMetadataResetVersion,
              store.graph.screenModelReferenceTombstones
            )
          )
        } finally {
          setSuppressYjsEvents(false)
        }
      }
      store.requestRender()
    } catch (error) {
      logCollabSyncError('Failed to apply remote graph changes', error)
    } finally {
      setSuppressGraphSync(false)
    }
  })

  yimages.observe((event) => {
    if (getSuppressYjsEvents()) return
    try {
      for (const [key, change] of event.changes.keys) {
        if (change.action === 'add' || change.action === 'update') {
          const data = yimages.get(key)
          if (data) store.graph.images.set(key, new Uint8Array(data))
        } else {
          store.graph.images.delete(key)
        }
      }
      store.requestRender()
    } catch (error) {
      logCollabSyncError('Failed to apply remote image changes', error)
    }
  })

  function applyVariablesToGraph() {
    if (!ycollections || !yvariables) return
    for (const id of store.graph.variableCollections.keys()) {
      if (!ycollections.has(id)) store.graph.variableCollections.delete(id)
    }
    for (const [id, value] of ycollections.entries()) {
      if (value && typeof value === 'object') {
        store.graph.variableCollections.set(id, structuredClone(value) as VariableCollection)
      }
    }
    for (const id of store.graph.variables.keys()) {
      if (!yvariables.has(id)) store.graph.variables.delete(id)
    }
    for (const [id, value] of yvariables.entries()) {
      if (value && typeof value === 'object') {
        store.graph.variables.set(id, structuredClone(value) as Variable)
      }
    }
    store.requestRender()
  }

  // Older documents and isolated node-only collaborators may not expose the
  // optional variable maps. Node/image synchronization must remain usable in
  // that case instead of failing during observer registration.
  if (ycollections && yvariables) {
    ycollections.observe(applyVariablesToGraph)
    yvariables.observe(applyVariablesToGraph)
  }

  yscreenModel?.observeDeep(() => {
    if (getSuppressYjsEvents()) return
    setSuppressGraphSync(true)
    try {
      const next = readAndNormalizeScreenModel(
        yscreenModel,
        getDeletedNodeIds(yscreenModel),
        store.graph
      )
      if (!next) return
      store.graph.mergeScreenModelReferenceTombstones(
        getReferenceTombstoneIds(yscreenModel, 'deletedStateIds'),
        getReferenceTombstoneIds(yscreenModel, 'deletedInteractionIds'),
        getReferenceTombstoneIds(yscreenModel, 'deletedFrameMembershipIds')
      )
      setSuppressYjsEvents(true)
      try {
        const resetVersion = yscreenModel.get('metadataResetVersion')
        if (
          typeof resetVersion === 'number' &&
          resetVersion > store.graph.screenModelMetadataResetVersion
        ) {
          store.graph.resetScreenModelMetadataEnvelope(resetVersion)
        }
        yscreenModel.doc?.transact(() =>
          writeScreenModelToYjs(
            yscreenModel,
            next,
            store.graph.screenModelMetadataResetVersion,
            store.graph.screenModelReferenceTombstones
          )
        )
      } finally {
        setSuppressYjsEvents(false)
      }
      store.graph.setScreenModel(next, { recordReferenceDeletions: false })
    } catch (error) {
      logCollabSyncError('Failed to apply Screen model changes', error)
    } finally {
      setSuppressGraphSync(false)
    }
  })
}

export function createYjsGraphSync({
  getStore,
  getYdoc,
  getYnodes,
  getYimages,
  getYvariables,
  getYcollections,
  getYscreenModel,
  setSuppressYjsEvents
}: YjsGraphSyncOptions) {
  let pendingPageSwitch: { store: EditorStore; pageId: string } | undefined
  let normalizingScreenModel = false

  function syncNodeToYjs(nodeId: string) {
    syncNode(nodeId, false)
  }

  function restoreNodeToYjs(nodeId: string) {
    syncNode(nodeId, true)
  }

  function syncNode(nodeId: string, restoreDeleted: boolean) {
    const store = getStore()
    const ydoc = getYdoc()
    const ynodes = getYnodes()
    if (!ydoc || !ynodes) return
    const node = store.graph.getNode(nodeId)
    if (!node) return

    const localYimages = getYimages()
    setSuppressYjsEvents(true)
    try {
      ydoc.transact(() => {
        let ynode = ynodes.get(nodeId)
        if (!ynode) {
          ynode = new Y.Map()
          ynodes.set(nodeId, ynode)
        }
        syncEncodedNodeToYMap(node, ynode)
        if (restoreDeleted) getDeletedNodeMap(getYscreenModel?.())?.delete(nodeId)

        if (localYimages) {
          for (const fill of node.fills) {
            if (fill.imageHash && !localYimages.has(fill.imageHash)) {
              const data = store.graph.images.get(fill.imageHash)
              if (data) localYimages.set(fill.imageHash, data)
            }
          }
        }
      })
    } catch (error) {
      logCollabSyncError(`Failed to sync node ${nodeId}`, error)
    } finally {
      setSuppressYjsEvents(false)
    }
  }

  function syncAllNodesToYjs() {
    const store = getStore()
    const ydoc = getYdoc()
    const ynodes = getYnodes()
    if (!ydoc || !ynodes) return
    const localYimages = getYimages()
    setSuppressYjsEvents(true)
    try {
      ydoc.transact(() => {
        for (const node of store.graph.getAllNodes()) {
          let ynode = ynodes.get(node.id)
          if (!ynode) {
            ynode = new Y.Map()
            ynodes.set(node.id, ynode)
          }
          syncEncodedNodeToYMap(node, ynode)
        }
      })
      if (localYimages) {
        ydoc.transact(() => {
          for (const [hash, data] of store.graph.images) {
            if (!localYimages.has(hash)) {
              localYimages.set(hash, data)
            }
          }
        })
      }
    } catch (error) {
      logCollabSyncError('Failed to sync document', error)
    } finally {
      setSuppressYjsEvents(false)
    }
  }

  function syncVariablesToYjs() {
    const store = getStore()
    const ydoc = getYdoc()
    const yvariables = getYvariables()
    const ycollections = getYcollections()
    if (!ydoc || !yvariables || !ycollections) return
    setSuppressYjsEvents(true)
    try {
      ydoc.transact(() => {
        for (const id of ycollections.keys()) {
          if (!store.graph.variableCollections.has(id)) ycollections.delete(id)
        }
        for (const id of yvariables.keys()) {
          if (!store.graph.variables.has(id)) yvariables.delete(id)
        }
        for (const [id, collection] of store.graph.variableCollections) {
          ycollections.set(id, structuredClone(collection))
        }
        for (const [id, variable] of store.graph.variables) {
          yvariables.set(id, structuredClone(variable))
        }
      })
    } finally {
      setSuppressYjsEvents(false)
    }
  }

  function syncScreenModelToYjs() {
    if (normalizingScreenModel) return
    const store = getStore()
    const ydoc = getYdoc()
    const root = getYscreenModel?.()
    if (!ydoc || !root) return
    setSuppressYjsEvents(true)
    try {
      ydoc.transact(() => {
        writeScreenModelToYjs(
          root,
          store.graph.screenModel,
          store.graph.screenModelMetadataResetVersion,
          store.graph.screenModelReferenceTombstones
        )
        const normalized = readAndNormalizeScreenModel(root, getDeletedNodeIds(root), store.graph)
        if (normalized && JSON.stringify(normalized) !== JSON.stringify(store.graph.screenModel)) {
          normalizingScreenModel = true
          try {
            store.graph.setScreenModel(normalized, {
              recordReferenceDeletions: false
            })
          } finally {
            normalizingScreenModel = false
          }
        }
        if (normalized) {
          writeScreenModelToYjs(
            root,
            store.graph.screenModel,
            store.graph.screenModelMetadataResetVersion,
            store.graph.screenModelReferenceTombstones
          )
        }
      })
      store.graph.clearScreenModelReferenceRestoreMarkers()
    } catch (error) {
      logCollabSyncError('Failed to sync Screen model', error)
    } finally {
      setSuppressYjsEvents(false)
    }
  }

  function applyYjsToGraph(events: Y.YEvent<Y.Map<unknown>>[]) {
    const store = getStore()
    const ynodes = getYnodes()
    if (!ynodes) return
    for (const event of events) {
      if (event.target === ynodes) {
        for (const [key, change] of event.changes.keys) {
          if (change.action === 'add') {
            const ynode = ynodes.get(key)
            if (ynode) applyYnodeToGraph(key, ynode)
          } else if (change.action === 'delete') {
            store.graph.deleteNode(key)
          }
        }
      } else if (event.target.parent === ynodes) {
        const nodeId = findNodeIdForYMap(event.target)
        if (nodeId) {
          const ynode = ynodes.get(nodeId)
          if (ynode) applyYnodeToGraph(nodeId, ynode)
        }
      }
    }
  }

  function findNodeIdForYMap(ymap: Y.Map<unknown>): string | null {
    const ynodes = getYnodes()
    if (!ynodes) return null
    for (const [key, value] of ynodes.entries()) {
      if (value === ymap) return key
    }
    return null
  }

  function applyYnodeToGraph(nodeId: string, ynode: Y.Map<unknown>) {
    const store = getStore()
    const existing = store.graph.getNode(nodeId)
    const props = decodeNodeFromYjs(ynode)
    const parentId = typeof props.parentId === 'string' ? props.parentId : null

    if (existing) {
      store.graph.updateNode(nodeId, props)
      if (parentId === null) store.graph.rootId = nodeId
      ensureCurrentPageExists(store)
      return
    }

    const type = props.type
    if (!type) return
    // Parent childIds may arrive before or after the child node.
    store.graph.createNodeWithId(nodeId, type, parentId, props)
    if (parentId === null) store.graph.rootId = nodeId
    ensureCurrentPageExists(store)
  }

  function ensureCurrentPageExists(store: EditorStore) {
    const pages = store.graph.getPages()
    if (pages.some((page) => page.id === store.state.currentPageId)) return
    if (pages.length === 0) return
    const pageId = pages[0].id
    if (pendingPageSwitch?.store === store && pendingPageSwitch.pageId === pageId) return
    const pending = { store, pageId }
    pendingPageSwitch = pending
    void store
      .switchPage(pageId)
      .catch((error: unknown) => {
        if (error instanceof Error && error.name === 'AbortError') return
        logCollabSyncError('Failed to switch to a synced page', error)
      })
      .finally(() => {
        if (pendingPageSwitch === pending) pendingPageSwitch = undefined
      })
  }

  return {
    syncNodeToYjs,
    restoreNodeToYjs,
    syncAllNodesToYjs,
    syncVariablesToYjs,
    syncScreenModelToYjs,
    applyYjsToGraph
  }
}

function getNestedMap(root: Y.Map<unknown>, key: string): Y.Map<unknown> {
  const existing = root.get(key)
  if (existing instanceof Y.Map) return existing as Y.Map<unknown>
  const nested = new Y.Map<unknown>()
  root.set(key, nested)
  return nested
}

function writeScreenModelToYjs(
  root: Y.Map<unknown>,
  model: ScreenModel,
  resetVersion: number,
  tombstones?: {
    stateIds: ReadonlySet<string>
    interactionIds: ReadonlySet<string>
    frameMembershipIds?: ReadonlySet<string>
    restoredStateIds?: ReadonlySet<string>
    restoredInteractionIds?: ReadonlySet<string>
    restoredFrameMembershipIds?: ReadonlySet<string>
  }
): void {
  writeScreenModelScalars(root, model, resetVersion)
  const screens = getNestedMap(root, 'screens')
  const screenStates = getNestedMap(root, 'screenStates')
  const screenFrames = getNestedMap(root, 'screenFrames')
  const interactions = getNestedMap(root, 'interactions')
  const codeBindings = getNestedMap(root, 'codeBindings')
  const deletedStateIds = getNestedMap(root, 'deletedStateIds')
  const deletedInteractionIds = getNestedMap(root, 'deletedInteractionIds')
  const deletedFrameMembershipIds = getNestedMap(root, 'deletedFrameMembershipIds')
  const activeFrameMembershipIds = new Set(
    model.screens.flatMap((screen) =>
      screen.frameIds.map((frameId) => getFrameMembershipId(screen.id, frameId))
    )
  )
  const activeStateIds = new Set(
    model.screens.flatMap((screen) => screen.states.map((state) => state.id))
  )
  const activeInteractionIds = new Set(model.interactions.map((interaction) => interaction.id))
  updateDeletionTombstones(
    deletedStateIds,
    activeStateIds,
    tombstones?.stateIds ?? [],
    tombstones?.restoredStateIds ?? []
  )
  updateDeletionTombstones(
    deletedInteractionIds,
    activeInteractionIds,
    tombstones?.interactionIds ?? [],
    tombstones?.restoredInteractionIds ?? []
  )
  updateDeletionTombstones(
    deletedFrameMembershipIds,
    activeFrameMembershipIds,
    tombstones?.frameMembershipIds ?? [],
    tombstones?.restoredFrameMembershipIds ?? []
  )
  const screenRecords = model.screens.map((screen) => ({
    ...screen,
    frameIds: [],
    states: []
  }))
  syncYMapEntries(screens, screenRecords, (screen) => screen.id)
  const stateEntries = model.screens.flatMap((screen) =>
    screen.states.map((state, position) => ({
      screenId: screen.id,
      state,
      position
    }))
  )
  const frameEntries = model.screens.flatMap((screen) =>
    screen.frameIds.map((frameId, position) => ({
      screenId: screen.id,
      frameId,
      position
    }))
  )
  mergeYMapEntries(screenStates, stateEntries, (entry) => entry.state.id)
  mergeYMapEntries(screenFrames, frameEntries, (entry) =>
    getFrameMembershipId(entry.screenId, entry.frameId)
  )
  for (const stateId of deletedStateIds.keys()) screenStates.delete(stateId)
  for (const membershipId of deletedFrameMembershipIds.keys()) screenFrames.delete(membershipId)
  if (root.get('screenMembershipSchema') !== 1) root.set('screenMembershipSchema', 1)
  syncYMapEntries(interactions, model.interactions, (interaction) => interaction.id)
  syncYMapEntries(codeBindings, model.codeBindings, (binding) => binding.designNodeId)
}

function getFrameMembershipId(screenId: string, frameId: string): string {
  return JSON.stringify([screenId, frameId])
}

function writeScreenModelScalars(
  root: Y.Map<unknown>,
  model: ScreenModel,
  resetVersion: number
): void {
  if (root.get('metadataResetVersion') !== resetVersion)
    root.set('metadataResetVersion', resetVersion)
  if (root.get('version') !== model.version) root.set('version', model.version)
  if (root.get('entryScreenId') !== model.entryScreenId) {
    root.set('entryScreenId', model.entryScreenId)
  }
}

function updateDeletionTombstones(
  tombstoneMap: Y.Map<unknown>,
  activeIds: ReadonlySet<string>,
  deletedIds: Iterable<string>,
  restoredIds: Iterable<string>
): void {
  for (const id of restoredIds) tombstoneMap.delete(id)
  for (const id of deletedIds) {
    if (!activeIds.has(id) && tombstoneMap.get(id) !== true) tombstoneMap.set(id, true)
  }
}

function syncYMapEntries<T>(map: Y.Map<unknown>, entries: T[], getId: (entry: T) => string): void {
  const activeIds = new Set(entries.map(getId))
  for (const id of map.keys()) {
    if (!activeIds.has(id)) map.delete(id)
  }
  mergeYMapEntries(map, entries, getId)
}

/** Merge stable membership records without deleting entries absent from a stale local snapshot. */
function mergeYMapEntries<T>(map: Y.Map<unknown>, entries: T[], getId: (entry: T) => string): void {
  for (const entry of entries) {
    const id = getId(entry)
    if (JSON.stringify(map.get(id)) !== JSON.stringify(entry)) {
      map.set(id, structuredClone(entry))
    }
  }
}

function getDeletedNodeMap(root: Y.Map<unknown> | null | undefined): Y.Map<unknown> | null {
  const deletedNodeIds = root?.get('deletedNodeIds')
  return deletedNodeIds instanceof Y.Map ? deletedNodeIds : null
}

function getDeletedNodeIds(root: Y.Map<unknown>): ReadonlySet<string> {
  return new Set(getDeletedNodeMap(root)?.keys())
}

function getReferenceTombstoneIds(root: Y.Map<unknown>, key: string): ReadonlySet<string> {
  const value = root.get(key)
  return value instanceof Y.Map ? new Set(value.keys()) : new Set()
}

function readAndNormalizeScreenModel(
  root: Y.Map<unknown>,
  deletedNodeIds: ReadonlySet<string> = new Set(),
  graph?: Pick<SceneGraph, 'getNode' | 'getPages'>
): ScreenModel | null {
  const model = readScreenModelCandidate(root)
  if (!model) return null
  const normalized = structuredClone(model)
  removeReferenceTombstones(normalized, root)
  if (deletedNodeIds.size > 0) removeDeletedNodeReferences(normalized, deletedNodeIds, graph)
  const screenIds = new Set(normalized.screens.map((screen) => screen.id))
  if (normalized.entryScreenId && !screenIds.has(normalized.entryScreenId)) {
    normalized.entryScreenId = null
  }
  const previousInteractionCount = normalized.interactions.length
  normalizeScreenInteractions(normalized, graph)
  if (
    normalized.interactions.length !== previousInteractionCount ||
    normalized.entryScreenId !== model.entryScreenId
  ) {
    console.warn('[Collab] Removed Screen interactions with dangling or conflicting references.')
  }
  const issues = validateScreenModel(normalized)
  if (issues.length > 0) {
    console.warn(
      '[Collab] Ignoring invalid Screen model entries without clearing the room:',
      issues
    )
    return null
  }
  return normalized
}

function isUnsupportedScreenMetadata(root: Y.Map<unknown>): boolean {
  const version = root.get('version')
  const codeBindings = root.get('codeBindings')
  const splitMembershipMissing =
    root.get('screenMembershipSchema') === 1 &&
    (!(root.get('screenStates') instanceof Y.Map) || !(root.get('screenFrames') instanceof Y.Map))
  return (
    (version !== 1 && version !== 2 && version !== 3) ||
    !(root.get('screens') instanceof Y.Map) ||
    !(root.get('interactions') instanceof Y.Map) ||
    splitMembershipMissing ||
    (codeBindings !== undefined && !(codeBindings instanceof Y.Map))
  )
}

function readScreenRecords(screensMap: Y.Map<unknown>): ScreenModel['screens'] {
  const rawScreens = [...screensMap.values()]
  const screens: ScreenModel['screens'] = []
  const seenScreenIds = new Set<string>()
  for (const value of rawScreens) {
    if (!isScreen(value) || seenScreenIds.has(value.id)) continue
    screens.push(structuredClone(value))
    seenScreenIds.add(value.id)
  }
  if (screens.length !== rawScreens.length) {
    console.warn('[Collab] Ignoring malformed Screen records.')
  }
  return screens
}

/** Rebuild each screen's states and frames from the separately merged membership maps. */
function applySplitMembership(root: Y.Map<unknown>, screens: ScreenModel['screens']): void {
  const screenStatesMap = root.get('screenStates')
  const screenFramesMap = root.get('screenFrames')
  if (root.get('screenMembershipSchema') !== 1) return
  if (!(screenStatesMap instanceof Y.Map) || !(screenFramesMap instanceof Y.Map)) return
  for (const screen of screens) {
    screen.states = []
    screen.frameIds = []
  }
  const screensById = new Map(screens.map((screen) => [screen.id, screen]))
  const stateEntries = [...screenStatesMap.values()]
    .filter(isScreenStateEntry)
    .sort(compareOrderedMembership)
  for (const entry of stateEntries) {
    screensById.get(entry.screenId)?.states.push(structuredClone(entry.state))
  }
  const frameEntries = [...screenFramesMap.values()]
    .filter(isScreenFrameEntry)
    .sort(compareOrderedMembership)
  for (const entry of frameEntries) {
    const screen = screensById.get(entry.screenId)
    if (screen && !screen.frameIds.includes(entry.frameId)) screen.frameIds.push(entry.frameId)
  }
}

function clonedValues(map: unknown): unknown[] | null {
  return map instanceof Y.Map ? [...map.values()].map((value) => structuredClone(value)) : null
}

function readScreenModelCandidate(root: Y.Map<unknown>): ScreenModel | null {
  const version = root.get('version')
  if (
    version === undefined &&
    root.get('screens') === undefined &&
    root.get('interactions') === undefined
  )
    return null
  const screensMap = root.get('screens')
  if (isUnsupportedScreenMetadata(root) || !(screensMap instanceof Y.Map)) {
    console.warn('[Collab] Ignoring malformed or unsupported Screen model metadata.')
    return null
  }
  const screens = readScreenRecords(screensMap)
  applySplitMembership(root, screens)
  const entryScreenId = root.get('entryScreenId')
  const codeBindings = clonedValues(root.get('codeBindings'))
  const model = migrateScreenModel({
    version,
    entryScreenId: typeof entryScreenId === 'string' ? entryScreenId : null,
    screens,
    interactions: clonedValues(root.get('interactions')),
    ...(codeBindings ? { codeBindings } : {})
  })
  if (
    !model ||
    validateScreenModel({ ...model, entryScreenId: null, interactions: [] }).length > 0
  ) {
    console.warn('[Collab] Ignoring malformed Screen model entries.')
    return null
  }
  return model
}

type ScreenStateEntry = {
  screenId: string
  state: ScreenModel['screens'][number]['states'][number]
  position: number
}
type ScreenFrameEntry = { screenId: string; frameId: string; position: number }

function isScreenStateEntry(value: unknown): value is ScreenStateEntry {
  if (!value || typeof value !== 'object') return false
  const entry = value as Partial<ScreenStateEntry>
  return (
    typeof entry.screenId === 'string' &&
    typeof entry.position === 'number' &&
    !!entry.state &&
    typeof entry.state.id === 'string'
  )
}

function isScreenFrameEntry(value: unknown): value is ScreenFrameEntry {
  if (!value || typeof value !== 'object') return false
  const entry = value as Partial<ScreenFrameEntry>
  return (
    typeof entry.screenId === 'string' &&
    typeof entry.frameId === 'string' &&
    typeof entry.position === 'number'
  )
}

function compareOrderedMembership(
  left: ScreenStateEntry | ScreenFrameEntry,
  right: ScreenStateEntry | ScreenFrameEntry
): number {
  const leftId = 'state' in left ? left.state.id : left.frameId
  const rightId = 'state' in right ? right.state.id : right.frameId
  return left.position - right.position || leftId.localeCompare(rightId)
}

function removeReferenceTombstones(model: ScreenModel, root: Y.Map<unknown>): void {
  const deletedReferenceStateIds = getReferenceTombstoneIds(root, 'deletedStateIds')
  const deletedInteractionIds = getReferenceTombstoneIds(root, 'deletedInteractionIds')
  const deletedFrameMembershipIds = getReferenceTombstoneIds(root, 'deletedFrameMembershipIds')
  for (const screen of model.screens) {
    screen.states = screen.states.filter((state) => !deletedReferenceStateIds.has(state.id))
    screen.frameIds = screen.frameIds.filter(
      (frameId) => !deletedFrameMembershipIds.has(getFrameMembershipId(screen.id, frameId))
    )
  }
  model.interactions = model.interactions.filter(
    (interaction) => !deletedInteractionIds.has(interaction.id)
  )
}

function removeDeletedNodeReferences(
  model: ScreenModel,
  deletedNodeIds: ReadonlySet<string>,
  graph?: Pick<SceneGraph, 'getNode' | 'getPages'>
): void {
  const deletedStateIds = new Map<string, Set<string>>()
  for (const screen of model.screens) {
    screen.frameIds = screen.frameIds.filter((frameId) => !deletedNodeIds.has(frameId))
    if (screen.defaultFrameId && deletedNodeIds.has(screen.defaultFrameId)) {
      screen.defaultFrameId =
        (graph && getScreenFrameIdsInDocumentOrder(screen, graph).at(0)) ??
        screen.frameIds.at(0) ??
        null
    }
    const removedStates = new Set(
      screen.states
        .filter((state) => typeof state.frameId === 'string' && deletedNodeIds.has(state.frameId))
        .map((state) => state.id)
    )
    if (removedStates.size > 0) {
      deletedStateIds.set(screen.id, removedStates)
      screen.states = screen.states.filter(
        (state) => typeof state.frameId !== 'string' || !deletedNodeIds.has(state.frameId)
      )
    }
  }
  model.interactions = model.interactions.filter((interaction) => {
    if (deletedNodeIds.has(interaction.sourceNodeId)) return false
    const action = interaction.action
    if (action.type === 'setScreenState') {
      return !deletedStateIds.get(action.targetScreenId)?.has(action.targetStateId)
    }
    if (action.type === 'setComponentVariant') {
      return (
        !deletedNodeIds.has(action.componentInstanceId) &&
        !deletedNodeIds.has(action.targetVariantId)
      )
    }
    return true
  })
  model.codeBindings = model.codeBindings.filter(
    (binding) => !deletedNodeIds.has(binding.designNodeId)
  )
}

function normalizeScreenInteractions(
  model: ScreenModel,
  graph?: Pick<SceneGraph, 'getNode' | 'getPages'>
): void {
  const screenIds = new Set(model.screens.map((screen) => screen.id))
  const statesByScreen = new Map(
    model.screens.map((screen) => [screen.id, new Set(screen.states.map((state) => state.id))])
  )
  const seenInteractionIds = new Set<string>()
  const seenInteractionSources = new Set<string>()
  model.interactions = model.interactions.filter((interaction) => {
    const action = interaction.action
    if (
      seenInteractionIds.has(interaction.id) ||
      seenInteractionSources.has(interaction.sourceNodeId)
    ) {
      return false
    }
    if ('targetScreenId' in action && !screenIds.has(action.targetScreenId)) return false
    if (
      action.type === 'setScreenState' &&
      !statesByScreen.get(action.targetScreenId)?.has(action.targetStateId)
    ) {
      return false
    }
    if (
      action.type === 'setComponentVariant' &&
      graph?.getNode(interaction.sourceNodeId) &&
      graph.getNode(action.componentInstanceId) &&
      graph.getNode(action.targetVariantId)
    ) {
      const issues = validateScreenModel(
        {
          version: model.version,
          entryScreenId: null,
          screens: [],
          interactions: [interaction],
          codeBindings: []
        },
        graph
      )
      if (
        issues.some(
          (issue) =>
            issue.code.startsWith('invalid-variant') ||
            issue.code === 'variant-source-outside-instance'
        )
      ) {
        return false
      }
    }
    seenInteractionIds.add(interaction.id)
    seenInteractionSources.add(interaction.sourceNodeId)
    return true
  })
}
