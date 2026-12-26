import { describe, expect, it } from 'bun:test'

import {
  createEmptyScreenModel,
  captureGraphCheckpoint,
  migrateScreenModel,
  resolveEntryScreen,
  restoreScreenModelReferences,
  SceneGraph,
  validateScreenModel,
  type ScreenModel
} from '@open-pencil/scene-graph'

import {
  cloneSceneGraphForFigExport,
  deserializeSceneGraph,
  serializeSceneGraph
} from '#core/kiwi/fig/parse/transfer'

import { expectDefined } from '#tests/helpers/assert'
function createScreen(id: string, frameIds: string[]) {
  return {
    id,
    name: id,
    route: null,
    frameIds,
    defaultFrameId: null,
    states: []
  }
}

describe('Screen model', () => {
  it('initializes each SceneGraph with an empty Screen model', () => {
    expect(new SceneGraph().screenModel).toEqual(createEmptyScreenModel())
  })

  it('starts empty and resolves the first valid frame deterministically', () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    if (!page) throw new Error('Expected a page')
    const firstFrame = graph.createNode('FRAME', page.id, { name: 'First' })
    const secondFrame = graph.createNode('FRAME', page.id, { name: 'Second' })
    const model: ScreenModel = createEmptyScreenModel()
    model.screens.push(createScreen('screen-a', [firstFrame.id, secondFrame.id]))

    expect(resolveEntryScreen(model, graph)).toEqual({
      screen: model.screens[0],
      frame: firstFrame
    })
  })

  it('skips Screens without visible root frames when choosing an implicit entry', () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    if (!page) throw new Error('Expected a page')
    const hiddenFrame = graph.createNode('FRAME', page.id, { visible: false })
    const hiddenDefaultFrame = graph.createNode('FRAME', page.id, {
      visible: false
    })
    const firstVisibleFrame = graph.createNode('FRAME', page.id)
    const model = createEmptyScreenModel()
    model.screens.push(createScreen('empty', []), createScreen('hidden', [hiddenFrame.id]), {
      ...createScreen('first-presentable', [hiddenDefaultFrame.id, firstVisibleFrame.id]),
      defaultFrameId: hiddenDefaultFrame.id
    })

    expect(resolveEntryScreen(model, graph)).toEqual({
      screen: model.screens[2],
      frame: firstVisibleFrame
    })
  })

  it('uses the explicit entry Screen and its default frame', () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    if (!page) throw new Error('Expected a page')
    const firstFrame = graph.createNode('FRAME', page.id)
    const defaultFrame = graph.createNode('FRAME', page.id)
    const model = createEmptyScreenModel()
    model.screens.push(createScreen('first', [firstFrame.id]))
    model.screens.push({
      ...createScreen('entry', [defaultFrame.id]),
      defaultFrameId: defaultFrame.id
    })
    model.entryScreenId = 'entry'

    expect(resolveEntryScreen(model, graph)).toEqual({
      screen: model.screens[1],
      frame: defaultFrame
    })
  })

  it('falls back by document frame order after the default frame is deleted', () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    if (!page) throw new Error('Expected a page')
    const firstAssociated = graph.createNode('FRAME', page.id, {
      name: 'First association'
    })
    const firstInDocument = graph.createNode('FRAME', page.id, {
      name: 'First in document'
    })
    graph.getNode(page.id)?.childIds.reverse()
    const model = createEmptyScreenModel()
    model.screens.push({
      ...createScreen('ordered', [firstAssociated.id, firstInDocument.id]),
      defaultFrameId: firstAssociated.id
    })
    graph.setScreenModel(model)

    expect(resolveEntryScreen(graph.screenModel, graph).frame?.id).toBe(firstAssociated.id)
    graph.deleteNode(firstAssociated.id)

    expect(graph.screenModel.screens[0]?.defaultFrameId).toBe(firstInDocument.id)
    expect(resolveEntryScreen(graph.screenModel, graph).frame?.id).toBe(firstInDocument.id)
  })

  it('does not substitute another Screen when the entry is missing or empty', () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    if (!page) throw new Error('Expected a page')
    const frame = graph.createNode('FRAME', page.id)
    const model = createEmptyScreenModel()
    model.screens.push(createScreen('empty-entry', []), createScreen('other', [frame.id]))
    model.entryScreenId = 'empty-entry'

    expect(resolveEntryScreen(model, graph)).toEqual({
      screen: model.screens[0],
      frame: null
    })
    model.entryScreenId = 'missing'
    expect(resolveEntryScreen(model, graph)).toEqual({
      screen: null,
      frame: null
    })
  })

  it('reports duplicate IDs, shared frames, and dangling references', () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    if (!page) throw new Error('Expected a page')
    const frame = graph.createNode('FRAME', page.id)
    const model = createEmptyScreenModel()
    model.entryScreenId = 'missing-screen'
    model.screens.push(createScreen('duplicate', [frame.id]))
    model.screens.push(createScreen('duplicate', [frame.id]))
    model.interactions.push({
      id: 'interaction',
      sourceNodeId: 'missing-node',
      trigger: { type: 'click' },
      action: { type: 'navigate', targetScreenId: 'missing-screen' }
    })
    model.interactions.push({
      id: 'second-interaction',
      sourceNodeId: 'missing-node',
      trigger: { type: 'click' },
      action: {
        type: 'setScreenState',
        targetScreenId: 'duplicate',
        targetStateId: 'missing-state'
      }
    })

    expect(validateScreenModel(model, graph).map((issue) => issue.code)).toEqual(
      expect.arrayContaining([
        'duplicate-screen-id',
        'frame-owned-by-multiple-screens',
        'missing-entry-screen',
        'missing-interaction-source',
        'missing-interaction-target',
        'missing-interaction-state',
        'duplicate-interaction-source'
      ])
    )
  })

  it('rejects malformed and future schema versions without throwing', () => {
    const migrated = migrateScreenModel({
      version: 1,
      entryScreenId: null,
      screens: [],
      interactions: []
    })
    expect(migrated).toEqual(createEmptyScreenModel())
    expect(validateScreenModel({ version: 99, screens: [], interactions: [] })).toEqual([
      expect.objectContaining({ code: 'unsupported-version' })
    ])
    expect(
      validateScreenModel({
        version: 2,
        screens: [{}],
        interactions: [],
        codeBindings: []
      })
    ).toEqual([expect.objectContaining({ code: 'unsupported-version' })])
    const model = createEmptyScreenModel()
    const invalidModel = {
      ...model,
      screens: [{ ...createScreen('screen', []), appBinding: { unexpected: 'value' } }]
    }
    expect(validateScreenModel(invalidModel)).toEqual([
      expect.objectContaining({ code: 'invalid-model' })
    ])
  })

  it('migrates valid v2 metadata to the current schema version', () => {
    expect(
      migrateScreenModel({
        version: 2,
        entryScreenId: null,
        screens: [],
        interactions: [],
        codeBindings: []
      })
    ).toEqual(createEmptyScreenModel())
  })

  it('validates component variant interactions against instance ancestry and component sets', () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    if (!page) throw new Error('Expected a page')
    const frame = graph.createNode('FRAME', page.id)
    const componentSet = graph.createNode('COMPONENT_SET', page.id)
    const current = graph.createNode('COMPONENT', componentSet.id)
    const target = graph.createNode('COMPONENT', componentSet.id)
    const source = graph.createNode('RECTANGLE', current.id, {
      name: 'Toggle'
    })
    const instance = graph.createInstance(current.id, frame.id)
    const instanceSourceId = instance?.childIds[0]
    const otherSet = graph.createNode('COMPONENT_SET', page.id)
    const unrelatedTarget = graph.createNode('COMPONENT', otherSet.id)
    if (!instance || !instanceSourceId) throw new Error('Expected an instance child')
    const model = createEmptyScreenModel()
    model.interactions.push({
      id: 'variant-action',
      sourceNodeId: instanceSourceId,
      trigger: { type: 'click' },
      action: {
        type: 'setComponentVariant',
        componentInstanceId: instance.id,
        targetVariantId: target.id
      }
    })

    expect(validateScreenModel(model, graph)).toEqual([])
    expect(
      validateScreenModel(
        {
          ...model,
          interactions: [
            {
              ...expectDefined(model.interactions[0]),
              action: {
                type: 'setComponentVariant',
                componentInstanceId: instance.id,
                targetVariantId: unrelatedTarget.id
              }
            }
          ]
        },
        graph
      ).map((issue) => issue.code)
    ).toContain('invalid-target-variant')
    expect(
      validateScreenModel(
        {
          ...model,
          interactions: [
            {
              ...expectDefined(model.interactions[0]),
              sourceNodeId: source.id
            }
          ]
        },
        graph
      ).map((issue) => issue.code)
    ).toContain('variant-source-outside-instance')

    graph.setScreenModel(model)
    graph.deleteNode(target.id)
    expect(graph.screenModel.interactions).toEqual([])
    expect(graph.screenModelReferenceTombstones.interactionIds.has('variant-action')).toBe(true)
    graph.restoreNodeWithId(target.id, 'COMPONENT', componentSet.id)
    graph.setScreenModel(
      restoreScreenModelReferences(
        graph.screenModel,
        model,
        new Set([target.id]),
        graph.screenModelReferenceTombstones,
        graph
      )
    )
    expect(graph.screenModel.interactions).toEqual(model.interactions)
    expect(graph.screenModelReferenceTombstones.interactionIds.has('variant-action')).toBe(false)
  })

  it('restores Screen metadata when a graph checkpoint rolls back', () => {
    const graph = new SceneGraph()
    graph.screenModel.screens.push(createScreen('before', []))
    const checkpoint = captureGraphCheckpoint(graph)
    graph.screenModel.screens.push(createScreen('after', []))

    expect(checkpoint.assertPropertiesOnly).toThrow(
      'Atomic tools must not change collections, assets or document metadata'
    )
    checkpoint.restore()

    expect(graph.screenModel.screens.map((screen) => screen.id)).toEqual(['before'])
  })

  it('restores only references tied to restored nodes and keeps independent model edits', () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    if (!page) throw new Error('Expected a page')
    const frame = graph.createNode('FRAME', page.id)
    const source = graph.createNode('RECTANGLE', frame.id)
    const other = graph.createNode('RECTANGLE', page.id)
    const snapshot = createEmptyScreenModel()
    snapshot.screens.push({
      id: 'home',
      name: 'Home',
      route: '/',
      frameIds: [frame.id],
      defaultFrameId: frame.id,
      states: [{ id: 'home-state', name: 'Default', frameId: frame.id }]
    })
    snapshot.interactions.push({
      id: 'source-link',
      sourceNodeId: source.id,
      trigger: { type: 'click' },
      action: { type: 'back' }
    })
    snapshot.interactions.push({
      id: 'previous-state-link',
      sourceNodeId: other.id,
      trigger: { type: 'click' },
      action: {
        type: 'setScreenState',
        targetScreenId: 'home',
        targetStateId: 'home-state'
      }
    })
    snapshot.codeBindings.push({
      designNodeId: source.id,
      sourceFile: 'src/Home.tsx'
    })

    const current = createEmptyScreenModel()
    const snapshotScreen = snapshot.screens[0]
    if (!snapshotScreen) throw new Error('Expected the Home Screen in the snapshot')
    current.screens.push({
      ...snapshotScreen,
      frameIds: [],
      defaultFrameId: null,
      states: []
    })
    current.interactions.push({
      id: 'independent-link',
      sourceNodeId: other.id,
      trigger: { type: 'click' },
      action: { type: 'back' }
    })
    const merged = restoreScreenModelReferences(current, snapshot, new Set([frame.id, source.id]))

    expect(merged.screens[0]?.frameIds).toEqual([frame.id])
    expect(merged.screens[0]?.states).toEqual(snapshotScreen.states)
    expect(merged.interactions.map((item) => item.id)).toEqual(['independent-link', 'source-link'])
    expect(merged.codeBindings).toEqual(snapshot.codeBindings)
  })

  it('does not reclaim a restored frame assigned to another Screen', () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    if (!page) throw new Error('Expected a page')
    const frame = graph.createNode('FRAME', page.id)
    const previous = createEmptyScreenModel()
    previous.screens.push({
      id: 'original',
      name: 'Original',
      route: null,
      frameIds: [frame.id],
      defaultFrameId: frame.id,
      states: [{ id: 'shared-state', name: 'Original state', frameId: frame.id }]
    })
    const current = createEmptyScreenModel()
    current.screens.push({
      id: 'original',
      name: 'Original',
      route: null,
      frameIds: [],
      defaultFrameId: null,
      states: []
    })
    current.screens.push({
      id: 'new-owner',
      name: 'New owner',
      route: null,
      frameIds: [frame.id],
      defaultFrameId: frame.id,
      states: [{ id: 'shared-state', name: 'New state', frameId: frame.id }]
    })

    const merged = restoreScreenModelReferences(current, previous, new Set([frame.id]))

    expect(merged.screens[0]?.frameIds).toEqual([])
    expect(merged.screens[0]?.states).toEqual([])
    expect(merged.screens[1]?.frameIds).toEqual([frame.id])
    expect(validateScreenModel(merged, graph)).toEqual([])
  })

  it('keeps explicit Screen reference removals when undo restores their nodes', () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    if (!page) throw new Error('Expected a page')
    const frame = graph.createNode('FRAME', page.id)
    const source = graph.createNode('RECTANGLE', frame.id)
    const snapshot = createEmptyScreenModel()
    snapshot.screens.push({
      id: 'home',
      name: 'Home',
      route: null,
      frameIds: [frame.id],
      defaultFrameId: frame.id,
      states: [{ id: 'compact', name: 'Compact', frameId: frame.id }]
    })
    snapshot.interactions.push({
      id: 'open-compact',
      sourceNodeId: source.id,
      trigger: { type: 'click' },
      action: {
        type: 'setScreenState',
        targetScreenId: 'home',
        targetStateId: 'compact'
      }
    })
    graph.setScreenModel(snapshot)

    const explicitlyRemoved = structuredClone(snapshot)
    explicitlyRemoved.screens[0]?.states.splice(0, 1)
    explicitlyRemoved.interactions = []
    graph.setScreenModel(explicitlyRemoved)
    graph.deleteNode(frame.id)
    graph.restoreNodeWithId(frame.id, 'FRAME', page.id)
    graph.restoreNodeWithId(source.id, 'RECTANGLE', frame.id)

    const merged = restoreScreenModelReferences(
      graph.screenModel,
      snapshot,
      new Set([frame.id, source.id]),
      graph.screenModelReferenceTombstones,
      graph
    )

    expect(merged.screens[0]?.states).toEqual([])
    expect(merged.interactions).toEqual([])
  })

  it('restores references automatically pruned with a deleted target frame', () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    if (!page) throw new Error('Expected a page')
    const frame = graph.createNode('FRAME', page.id)
    const source = graph.createNode('RECTANGLE', page.id)
    const snapshot = createEmptyScreenModel()
    snapshot.screens.push({
      id: 'home',
      name: 'Home',
      route: null,
      frameIds: [frame.id],
      defaultFrameId: frame.id,
      states: [{ id: 'compact', name: 'Compact', frameId: frame.id }]
    })
    snapshot.interactions.push({
      id: 'open-compact',
      sourceNodeId: source.id,
      trigger: { type: 'click' },
      action: {
        type: 'setScreenState',
        targetScreenId: 'home',
        targetStateId: 'compact'
      }
    })
    graph.setScreenModel(snapshot)

    graph.deleteNode(frame.id)
    graph.restoreNodeWithId(frame.id, 'FRAME', page.id)
    const merged = restoreScreenModelReferences(
      graph.screenModel,
      snapshot,
      new Set([frame.id]),
      graph.screenModelReferenceTombstones,
      graph
    )

    expect(merged.screens[0]?.states).toEqual(snapshot.screens[0]?.states)
    expect(merged.interactions).toEqual(snapshot.interactions)
  })

  it('restores a deleted default frame when undo returns its automatic fallback', () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    if (!page) throw new Error('Expected a page')
    const primary = graph.createNode('FRAME', page.id)
    const secondary = graph.createNode('FRAME', page.id)
    const snapshot = createEmptyScreenModel()
    snapshot.screens.push({
      id: 'home',
      name: 'Home',
      route: null,
      frameIds: [primary.id, secondary.id],
      defaultFrameId: primary.id,
      states: []
    })
    graph.setScreenModel(snapshot)

    graph.deleteNode(primary.id)
    graph.restoreNodeWithId(primary.id, 'FRAME', page.id)
    const merged = restoreScreenModelReferences(
      graph.screenModel,
      snapshot,
      new Set([primary.id]),
      graph.screenModelReferenceTombstones,
      graph
    )

    expect(merged.screens[0]?.defaultFrameId).toBe(primary.id)
  })

  it('restores chained default-frame deletions in undo order', () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    if (!page) throw new Error('Expected a page')
    const first = graph.createNode('FRAME', page.id)
    const second = graph.createNode('FRAME', page.id)
    const third = graph.createNode('FRAME', page.id)
    const original = createEmptyScreenModel()
    original.screens.push({
      id: 'home',
      name: 'Home',
      route: null,
      frameIds: [first.id, second.id, third.id],
      defaultFrameId: first.id,
      states: []
    })
    graph.setScreenModel(original)
    graph.deleteNode(first.id)
    const beforeSecondDelete = structuredClone(graph.screenModel)
    graph.deleteNode(second.id)
    const beforeUndoSecond = structuredClone(graph.screenModel)
    graph.restoreNodeWithId(second.id, 'FRAME', page.id)
    const afterUndoSecond = restoreScreenModelReferences(
      graph.screenModel,
      beforeSecondDelete,
      new Set([second.id]),
      graph.screenModelReferenceTombstones,
      graph
    )
    graph.setScreenModel(afterUndoSecond)
    expect(graph.screenModel.screens[0]?.defaultFrameId).toBe(second.id)

    graph.restoreNodeWithId(first.id, 'FRAME', page.id)
    const afterUndoFirst = restoreScreenModelReferences(
      graph.screenModel,
      original,
      new Set([first.id]),
      graph.screenModelReferenceTombstones,
      graph
    )
    graph.setScreenModel(afterUndoFirst)
    expect(graph.screenModel.screens[0]?.defaultFrameId).toBe(first.id)
    expect(beforeUndoSecond.screens[0]?.defaultFrameId).toBe(third.id)
  })

  it('keeps default restoration history across a Screen deletion undo', () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    if (!page) throw new Error('Expected a page')
    const first = graph.createNode('FRAME', page.id)
    const second = graph.createNode('FRAME', page.id)
    const original = createEmptyScreenModel()
    original.screens.push({
      id: 'home',
      name: 'Home',
      route: null,
      frameIds: [first.id, second.id],
      defaultFrameId: first.id,
      states: []
    })
    graph.setScreenModel(original)
    graph.deleteNode(first.id)
    const modelAfterFrameDelete = structuredClone(graph.screenModel)
    graph.setScreenModel(createEmptyScreenModel())
    graph.setScreenModel(modelAfterFrameDelete)
    graph.restoreNodeWithId(first.id, 'FRAME', page.id)

    const merged = restoreScreenModelReferences(
      graph.screenModel,
      original,
      new Set([first.id]),
      graph.screenModelReferenceTombstones,
      graph
    )

    expect(merged.screens[0]?.defaultFrameId).toBe(first.id)
  })

  it('preserves an independent default-frame reset made after deletion', () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    if (!page) throw new Error('Expected a page')
    const primary = graph.createNode('FRAME', page.id)
    const secondary = graph.createNode('FRAME', page.id)
    const snapshot = createEmptyScreenModel()
    snapshot.screens.push({
      id: 'home',
      name: 'Home',
      route: null,
      frameIds: [primary.id, secondary.id],
      defaultFrameId: primary.id,
      states: []
    })
    graph.setScreenModel(snapshot)

    graph.deleteNode(primary.id)
    const independentEdit = structuredClone(graph.screenModel)
    if (independentEdit.screens[0]) independentEdit.screens[0].defaultFrameId = null
    graph.setScreenModel(independentEdit)
    graph.restoreNodeWithId(primary.id, 'FRAME', page.id)
    const merged = restoreScreenModelReferences(
      graph.screenModel,
      snapshot,
      new Set([primary.id]),
      graph.screenModelReferenceTombstones,
      graph
    )

    expect(merged.screens[0]?.defaultFrameId).toBeNull()
  })

  it('does not restore an interaction when its source was removed and only its target state returns', () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    if (!page) throw new Error('Expected a page')
    const frame = graph.createNode('FRAME', page.id)
    const source = graph.createNode('RECTANGLE', page.id)
    const snapshot = createEmptyScreenModel()
    snapshot.screens.push({
      id: 'home',
      name: 'Home',
      route: null,
      frameIds: [frame.id],
      defaultFrameId: frame.id,
      states: [{ id: 'compact', name: 'Compact', frameId: frame.id }]
    })
    snapshot.interactions.push({
      id: 'open-compact',
      sourceNodeId: source.id,
      trigger: { type: 'click' },
      action: {
        type: 'setScreenState',
        targetScreenId: 'home',
        targetStateId: 'compact'
      }
    })
    const current = structuredClone(snapshot)
    current.screens[0]?.states.splice(0, 1)
    current.interactions = []
    graph.deleteNode(source.id)
    graph.setScreenModel(current)

    const merged = restoreScreenModelReferences(
      current,
      snapshot,
      new Set([frame.id]),
      graph.screenModelReferenceTombstones,
      graph
    )

    expect(merged.screens[0]?.states).toHaveLength(1)
    expect(merged.interactions).toEqual([])
  })

  it('emits a restore event when checkpoint rollback revives a deleted node', () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    if (!page) throw new Error('Expected a page')
    const frame = graph.createNode('FRAME', page.id)
    const restored: string[] = []
    graph.onNodeEvents({ restored: (node) => restored.push(node.id) })
    const checkpoint = captureGraphCheckpoint(graph)

    graph.deleteNode(frame.id)
    checkpoint.restore()

    expect(graph.getNode(frame.id)?.type).toBe('FRAME')
    expect(restored).toEqual([frame.id])
  })

  it('restores Screen reference tombstones when a checkpoint rolls back', () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    if (!page) throw new Error('Expected a page')
    const frame = graph.createNode('FRAME', page.id)
    const source = graph.createNode('RECTANGLE', frame.id)
    const original = createEmptyScreenModel()
    original.screens.push({
      id: 'home',
      name: 'Home',
      route: null,
      frameIds: [frame.id],
      defaultFrameId: frame.id,
      states: [{ id: 'compact', name: 'Compact', frameId: frame.id }]
    })
    original.interactions.push({
      id: 'open-compact',
      sourceNodeId: source.id,
      trigger: { type: 'click' },
      action: {
        type: 'setScreenState',
        targetScreenId: 'home',
        targetStateId: 'compact'
      }
    })
    graph.setScreenModel(original)
    const checkpoint = captureGraphCheckpoint(graph)
    const frameMembershipId = JSON.stringify(['home', frame.id])
    const removed = structuredClone(original)
    removed.screens[0]?.states.splice(0, 1)
    removed.screens[0]?.frameIds.splice(0, 1)
    expectDefined(removed.screens[0]).defaultFrameId = null
    removed.interactions = []

    graph.setScreenModel(removed)
    expect(graph.screenModelReferenceTombstones.stateIds.has('compact')).toBe(true)
    expect(graph.screenModelReferenceTombstones.interactionIds.has('open-compact')).toBe(true)
    expect(graph.screenModelReferenceTombstones.frameMembershipIds.has(frameMembershipId)).toBe(
      true
    )
    checkpoint.restore()
    expect(graph.screenModelReferenceTombstones.frameMembershipIds.has(frameMembershipId)).toBe(
      false
    )

    graph.deleteNode(frame.id)
    graph.restoreNodeWithId(frame.id, 'FRAME', page.id)
    graph.restoreNodeWithId(source.id, 'RECTANGLE', frame.id)
    const merged = restoreScreenModelReferences(
      graph.screenModel,
      original,
      new Set([frame.id, source.id]),
      graph.screenModelReferenceTombstones,
      graph
    )

    expect(merged.screens[0]?.states).toEqual(original.screens[0]?.states)
    expect(merged.interactions).toEqual(original.interactions)
  })

  it('preserves Screen and foreign FIG metadata in worker transfer and export clones', () => {
    const graph = new SceneGraph()
    graph.screenModel.screens.push(createScreen('screen', []))
    graph.figMetadata = { custom: { retained: true } }

    const restored = deserializeSceneGraph(serializeSceneGraph(graph))
    const clone = cloneSceneGraphForFigExport(graph)

    expect(restored.screenModel).toEqual(graph.screenModel)
    expect(restored.figMetadata).toEqual(graph.figMetadata)
    expect(clone.screenModel).toEqual(graph.screenModel)
    expect(clone.figMetadata).toEqual(graph.figMetadata)
  })

  it('migrates v1 models in native worker transfer payloads', () => {
    const graph = new SceneGraph()
    const payload = serializeSceneGraph(graph)
    const legacyModel = {
      version: 1,
      entryScreenId: null,
      screens: [],
      interactions: []
    }
    const restored = deserializeSceneGraph({
      ...payload,
      screenModel: legacyModel
    })
    expect(restored.screenModel).toEqual(createEmptyScreenModel())
  })

  it('detaches deleted frames and removes interactions sourced from deleted nodes', () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    if (!page) throw new Error('Expected a page')
    const first = graph.createNode('FRAME', page.id, { name: 'First' })
    const second = graph.createNode('FRAME', page.id, { name: 'Second' })
    const button = graph.createNode('RECTANGLE', first.id, {
      name: 'Continue'
    })
    const stateAction = graph.createNode('RECTANGLE', second.id, {
      name: 'Show state'
    })
    const model = createEmptyScreenModel()
    model.screens.push({
      id: 'home',
      name: 'Home',
      route: '/',
      frameIds: [first.id, second.id],
      defaultFrameId: first.id,
      states: [{ id: 'first', name: 'first', frameId: first.id }]
    })
    model.interactions.push({
      id: 'continue',
      sourceNodeId: button.id,
      trigger: { type: 'click' },
      action: { type: 'back' }
    })
    model.interactions.push({
      id: 'state-action',
      sourceNodeId: stateAction.id,
      trigger: { type: 'click' },
      action: {
        type: 'setScreenState',
        targetScreenId: 'home',
        targetStateId: 'first'
      }
    })
    model.codeBindings.push({
      designNodeId: button.id,
      sourceFile: 'src/Continue.tsx',
      symbol: 'Continue'
    })
    graph.setScreenModel(model)

    graph.deleteNode(first.id)

    expect(graph.screenModel.screens[0]?.frameIds).toEqual([second.id])
    expect(graph.screenModel.screens[0]?.defaultFrameId).toBe(second.id)
    expect(graph.screenModel.screens[0]?.states).toEqual([])
    expect(graph.screenModel.interactions).toEqual([])
    expect(graph.screenModel.codeBindings).toEqual([])
  })

  it('validates application code bindings by stable design node ID', () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    if (!page) throw new Error('Expected a page')
    const node = graph.createNode('COMPONENT', page.id, { name: 'Sidebar' })
    const model = createEmptyScreenModel()
    model.codeBindings.push({
      designNodeId: node.id,
      sourceFile: 'src/components/Sidebar.tsx',
      symbol: 'Sidebar',
      runtimeSelector: '[data-op-node="sidebar"]'
    })
    expect(validateScreenModel(model, graph)).toEqual([])
    const binding = model.codeBindings[0]
    if (!binding) throw new Error('Expected the code binding to be present')
    model.codeBindings.push({ ...binding })
    expect(validateScreenModel(model, graph).map((issue) => issue.code)).toContain(
      'duplicate-code-binding'
    )
  })
})
