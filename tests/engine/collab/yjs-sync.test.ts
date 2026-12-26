import { describe, test, expect, spyOn } from 'bun:test'

import { create as createPRNG } from 'lib0/prng'
import * as Y from 'yjs'
import { TestConnector, type TestYInstance } from 'yjs/testHelper'

import type { Fill, GeometryPath, SceneNode } from '@open-pencil/scene-graph'
import {
  createEmptyScreenModel,
  restoreScreenModelReferences,
  SceneGraph
} from '@open-pencil/scene-graph'
import { nodeVisualBounds } from '@open-pencil/scene-graph/geometry'
import { createDefaultSourceMetadata } from '@open-pencil/scene-graph/node-defaults'

import { decodeNodeFromYjs, syncEncodedNodeToYMap } from '@/app/collab/node-codec'
import {
  bindCollabGraphEvents,
  createYjsGraphSync,
  registerYjsObservers
} from '@/app/collab/yjs-sync'
import { createEditorStore } from '@/app/editor/session'

import { expectDefined, getNodeOrThrow } from '#tests/helpers/assert'
import { connectYDocs } from '#tests/helpers/yjs'

// Test copy of the private apply path.
function applyYnodeToGraph(peer: SceneGraph, nodeId: string, ynode: Y.Map<unknown>) {
  const props = decodeNodeFromYjs(ynode)
  if (peer.getNode(nodeId)) {
    peer.updateNode(nodeId, props as Partial<SceneNode>)
    return
  }
  const type = props.type as SceneNode['type'] | undefined
  if (!type) return
  const parentId = typeof props.parentId === 'string' ? props.parentId : null
  peer.createNodeWithId(nodeId, type, parentId, props as Partial<SceneNode>)
  if (parentId === null) peer.rootId = nodeId
}

function seedHostIntoYjs(host: SceneGraph): Y.Map<Y.Map<unknown>> {
  const doc = new Y.Doc()
  const ynodes = doc.getMap<Y.Map<unknown>>('nodes')
  doc.transact(() => {
    for (const node of host.getAllNodes()) {
      const ynode = new Y.Map<unknown>()
      ynodes.set(node.id, ynode)
      syncEncodedNodeToYMap(node, ynode)
    }
  })
  return ynodes
}

function firstPage(graph: SceneGraph): SceneNode {
  return expectDefined(graph.getPages()[0], 'first page')
}

type SyncedStores = ReturnType<typeof createSyncedStores>

type SyncedStoreOptions = {
  hostDoc?: Y.Doc
  peerDoc?: Y.Doc
  connectImmediately?: boolean
}

function createSyncedStores(options: SyncedStoreOptions = {}) {
  const hostStore = createEditorStore(new SceneGraph())
  const peerStore = createEditorStore(new SceneGraph())
  const hostDoc = options.hostDoc ?? new Y.Doc()
  const peerDoc = options.peerDoc ?? new Y.Doc()
  const hostNodes = hostDoc.getMap<Y.Map<unknown>>('nodes')
  const peerNodes = peerDoc.getMap<Y.Map<unknown>>('nodes')
  const hostImages = hostDoc.getMap<Uint8Array>('images')
  const peerImages = peerDoc.getMap<Uint8Array>('images')
  const hostScreenModel = hostDoc.getMap<unknown>('screenModel')
  const peerScreenModel = peerDoc.getMap<unknown>('screenModel')
  let hostSuppressYjsEvents = false
  let peerSuppressYjsEvents = false
  let hostSuppressGraphSync = false
  let peerSuppressGraphSync = false

  const hostSync = createYjsGraphSync({
    getStore: () => hostStore,
    getYdoc: () => hostDoc,
    getYnodes: () => hostNodes,
    getYimages: () => hostImages,
    getYscreenModel: () => hostScreenModel,
    setSuppressYjsEvents: (value) => {
      hostSuppressYjsEvents = value
    }
  })
  const peerSync = createYjsGraphSync({
    getStore: () => peerStore,
    getYdoc: () => peerDoc,
    getYnodes: () => peerNodes,
    getYimages: () => peerImages,
    getYscreenModel: () => peerScreenModel,
    setSuppressYjsEvents: (value) => {
      peerSuppressYjsEvents = value
    }
  })

  registerYjsObservers({
    store: hostStore,
    ynodes: hostNodes,
    yimages: hostImages,
    yscreenModel: hostScreenModel,
    getSuppressYjsEvents: () => hostSuppressYjsEvents,
    setSuppressYjsEvents: (value) => {
      hostSuppressYjsEvents = value
    },
    setSuppressGraphSync: (value) => {
      hostSuppressGraphSync = value
    },
    applyYjsToGraph: hostSync.applyYjsToGraph
  })
  registerYjsObservers({
    store: peerStore,
    ynodes: peerNodes,
    yimages: peerImages,
    yscreenModel: peerScreenModel,
    getSuppressYjsEvents: () => peerSuppressYjsEvents,
    setSuppressYjsEvents: (value) => {
      peerSuppressYjsEvents = value
    },
    setSuppressGraphSync: (value) => {
      peerSuppressGraphSync = value
    },
    applyYjsToGraph: peerSync.applyYjsToGraph
  })

  const disconnectYDocs =
    options.connectImmediately === false ? undefined : connectYDocs(hostDoc, peerDoc)

  return {
    hostStore,
    peerStore,
    hostSync,
    peerSync,
    hostDoc,
    peerDoc,
    disconnectYDocs,
    get hostSuppressGraphSync() {
      return hostSuppressGraphSync
    },
    get peerSuppressGraphSync() {
      return peerSuppressGraphSync
    },
    cleanup: () => {
      hostStore.preparationController.dispose()
      peerStore.preparationController.dispose()
      disconnectYDocs?.()
      hostDoc.destroy()
      peerDoc.destroy()
    }
  }
}

async function withSyncedStores(
  run: (stores: SyncedStores) => void | Promise<void>,
  options: SyncedStoreOptions = {}
) {
  const stores = createSyncedStores(options)
  try {
    await run(stores)
  } finally {
    stores.cleanup()
  }
}

describe('collab yjs-sync', () => {
  test('createNodeWithId forces the requested id even if synced props contain a stale id', () => {
    const graph = new SceneGraph()
    const page = firstPage(graph)
    const node = graph.createNodeWithId('remote-id', 'RECTANGLE', page.id, {
      id: 'stale-local-id',
      width: 50
    })

    expect(node.id).toBe('remote-id')
    expect(graph.getNode('remote-id')).toBe(node)
    expect(graph.getNode('stale-local-id')).toBeUndefined()
    expect(page.childIds).toContain('remote-id')
  })

  test('excludes derived text pictures from collaboration payloads', () => {
    const graph = new SceneGraph()
    const page = firstPage(graph)
    const text = graph.createNode('TEXT', page.id, {
      text: 'Shared text',
      textPicture: new Uint8Array([4, 5, 6])
    })
    const doc = new Y.Doc()
    const ynode = new Y.Map<unknown>()
    doc.getMap<Y.Map<unknown>>('nodes').set(text.id, ynode)

    syncEncodedNodeToYMap(text, ynode)

    expect(ynode.has('textPicture')).toBe(false)
    ynode.set('textPicture', new Uint8Array([9]))
    expect(decodeNodeFromYjs(ynode).textPicture).toBeNull()
  })

  test('normalizes malformed source metadata and geometry at the remote boundary', () => {
    const doc = new Y.Doc()
    const ynode = new Y.Map<unknown>()
    doc.getMap<Y.Map<unknown>>('nodes').set('remote', ynode)
    ynode.set('source', { format: 'fig', fig: { rawNodeFields: 'invalid' } })
    ynode.set('fillGeometry', [
      {
        windingRule: 'EVENODD',
        commandsBlob: new Uint8Array([0]),
        fills: [
          null,
          'invalid',
          {
            type: 'GRADIENT_LINEAR',
            color: { r: 0, g: 0, b: 0, a: 1 },
            opacity: 1,
            visible: true,
            gradientStops: 'invalid'
          },
          {
            type: 'NOISE',
            color: { r: 0, g: 0, b: 0, a: 1 },
            opacity: 1,
            visible: true,
            noiseSize: 'invalid'
          },
          {
            type: 'GRADIENT_LINEAR',
            color: { r: 0, g: 0, b: 0, a: 1 },
            opacity: 0.8,
            visible: true,
            gradientStops: [
              { color: { r: 1, g: 0, b: 0, a: 1 }, position: 0 },
              { color: { r: 0, g: 0, b: 1, a: 1 }, position: 1 }
            ],
            gradientTransform: {
              m00: 1,
              m01: 0,
              m02: 0,
              m10: 0,
              m11: 1,
              m12: 0
            }
          },
          {
            type: 'SOLID',
            color: { r: 1, g: 0, b: 0, a: 1 },
            opacity: 1,
            visible: true
          }
        ]
      },
      { windingRule: 'NONZERO', commandsBlob: 'invalid' }
    ])
    ynode.set('strokeGeometry', 'invalid')

    const props = decodeNodeFromYjs(ynode)
    const source = props.source as SceneNode['source']
    const fillGeometry = props.fillGeometry as GeometryPath[]

    expect(source).toEqual({
      ...createDefaultSourceMetadata(),
      format: 'fig'
    })
    expect(fillGeometry).toHaveLength(1)
    expect(fillGeometry[0]?.commandsBlob).toBeInstanceOf(Uint8Array)
    expect(fillGeometry[0]?.fills).toHaveLength(2)
    expect(fillGeometry[0]?.fills?.[0]).toMatchObject({
      type: 'GRADIENT_LINEAR',
      opacity: 0.8,
      gradientStops: [
        { color: { r: 1, g: 0, b: 0, a: 1 }, position: 0 },
        { color: { r: 0, g: 0, b: 1, a: 1 }, position: 1 }
      ],
      gradientTransform: { m00: 1, m01: 0, m02: 0, m10: 0, m11: 1, m12: 0 }
    })
    expect(fillGeometry[0]?.fills?.[1]?.type).toBe('SOLID')
    expect(props.strokeGeometry).toEqual([])
  })

  test('binary geometry fields round-trip as Uint8Array, not strings', () => {
    const host = new SceneGraph()
    const page = firstPage(host)
    const blob = new Uint8Array([1, 2, 3, 250])
    const geometry: GeometryPath[] = [{ windingRule: 'NONZERO', commandsBlob: blob }]
    const ellipse = host.createNode('ELLIPSE', page.id, {
      width: 100,
      height: 100,
      fillGeometry: geometry
    })

    const doc = new Y.Doc()
    const ynode = new Y.Map<unknown>()
    doc.getMap<Y.Map<unknown>>('nodes').set(ellipse.id, ynode)
    syncEncodedNodeToYMap(ellipse, ynode)
    blob[0] = 99
    const props = decodeNodeFromYjs(ynode)

    expect(typeof ynode.get('fillGeometry')).not.toBe('string')
    const decoded = props.fillGeometry as GeometryPath[]
    expect(Array.isArray(decoded)).toBe(true)
    const commandsBlob = expectDefined(decoded[0], 'decoded geometry path').commandsBlob
    expect(commandsBlob).toBeInstanceOf(Uint8Array)
    expect(Array.from(commandsBlob)).toEqual([1, 2, 3, 250])
    expect(Array.isArray(props.strokeGeometry)).toBe(true)
  })

  test('a fresh peer reconstructs one ellipse, no duplicate childIds, order-independent', () => {
    const host = new SceneGraph()
    const hostPage = firstPage(host)
    const ellipse = host.createNode('ELLIPSE', hostPage.id, {
      width: 80,
      height: 60
    })

    const ynodes = seedHostIntoYjs(host)

    const peer = new SceneGraph()
    const ids = [...ynodes.keys()].reverse()
    for (const id of ids) applyYnodeToGraph(peer, id, expectDefined(ynodes.get(id), `ynode ${id}`))

    const peerEllipse = getNodeOrThrow(peer, ellipse.id)
    expect(peerEllipse.type).toBe('ELLIPSE')
    expect(peerEllipse.parentId).toBe(hostPage.id)

    const peerPage = getNodeOrThrow(peer, hostPage.id)
    const refs = peerPage.childIds.filter((c) => c === ellipse.id)
    expect(refs).toHaveLength(1)
    expect(peer.getPages().map((page) => page.id)).toContain(hostPage.id)
  })

  test('a live-created node links into its parent even when the parent childIds was not re-synced', () => {
    const host = new SceneGraph()
    const hostPage = firstPage(host)
    const rect = host.createNode('RECTANGLE', hostPage.id, {
      width: 50,
      height: 50
    })

    const doc = new Y.Doc()
    const ynodes = doc.getMap<Y.Map<unknown>>('nodes')
    doc.transact(() => {
      const pageYnode = new Y.Map<unknown>()
      ynodes.set(hostPage.id, pageYnode)
      syncEncodedNodeToYMap({ ...hostPage, childIds: [] } as SceneNode, pageYnode)

      const rectYnode = new Y.Map<unknown>()
      ynodes.set(rect.id, rectYnode)
      syncEncodedNodeToYMap(rect, rectYnode)
    })

    const peer = new SceneGraph()
    applyYnodeToGraph(peer, hostPage.id, expectDefined(ynodes.get(hostPage.id), 'page ynode'))
    applyYnodeToGraph(peer, rect.id, expectDefined(ynodes.get(rect.id), 'rect ynode'))

    const peerPage = getNodeOrThrow(peer, hostPage.id)
    expect(peerPage.childIds).toEqual([rect.id])
    expect(getNodeOrThrow(peer, rect.id).type).toBe('RECTANGLE')
  })

  test('deduplicates a pending page switch and handles its rejection', async () => {
    await withSyncedStores(async ({ hostStore, peerStore, hostSync }) => {
      const page = firstPage(hostStore.graph)
      const node = hostStore.graph.createNode('RECTANGLE', page.id)
      const { promise: pending, reject: rejectSwitch } = Promise.withResolvers<undefined>()
      const switchPage = spyOn(peerStore, 'switchPage').mockReturnValue(pending)
      const log = spyOn(console, 'error').mockImplementation(() => undefined)
      try {
        hostSync.syncAllNodesToYjs()
        hostSync.syncNodeToYjs(node.id)
        expect(switchPage).toHaveBeenCalledTimes(1)
        const error = new Error('Page preparation failed')
        rejectSwitch(error)
        await pending.catch(() => undefined)
        await Promise.resolve()
        expect(log).toHaveBeenCalledWith('[Collab] Failed to switch to a synced page:', error)
      } finally {
        switchPage.mockRestore()
        log.mockRestore()
      }
    })
  })

  test('syncAllNodesToYjs populates peer graph and current page', async () => {
    await withSyncedStores(async ({ hostStore, peerStore, hostSync }) => {
      const hostPage = firstPage(hostStore.graph)
      const rect = hostStore.graph.createNode('RECTANGLE', hostPage.id, {
        width: 80,
        height: 60
      })

      const pageChanged = new Promise<void>((resolve) => {
        const off = peerStore.onEditorEvent('page:changed', () => {
          off()
          resolve()
        })
      })
      hostSync.syncAllNodesToYjs()

      expect(peerStore.graph.rootId).toBe(hostStore.graph.rootId)
      await pageChanged
      expect(peerStore.state.currentPageId).toBe(hostPage.id)
      expect(peerStore.graph.getPages().map((page) => page.id)).toContain(hostPage.id)
      expect(getNodeOrThrow(peerStore.graph, rect.id).type).toBe('RECTANGLE')
    })
  })

  test('live-created and edited nodes sync in both directions', async () => {
    await withSyncedStores(({ hostStore, peerStore, hostSync, peerSync }) => {
      const hostPage = firstPage(hostStore.graph)
      hostSync.syncAllNodesToYjs()

      const rect = hostStore.graph.createNode('RECTANGLE', hostPage.id, {
        width: 50,
        height: 50
      })
      hostSync.syncNodeToYjs(rect.id)

      const peerRect = getNodeOrThrow(peerStore.graph, rect.id)
      expect(peerRect.parentId).toBe(hostPage.id)
      expect(getNodeOrThrow(peerStore.graph, hostPage.id).childIds).toContain(rect.id)

      peerStore.graph.updateNode(rect.id, { x: 42, y: 24 })
      peerSync.syncNodeToYjs(rect.id)

      expect(getNodeOrThrow(hostStore.graph, rect.id).x).toBe(42)
      expect(getNodeOrThrow(hostStore.graph, rect.id).y).toBe(24)
    })
  })

  test('unchanged node synchronization emits no Yjs update', async () => {
    await withSyncedStores(({ hostStore, hostSync, hostDoc }) => {
      const hostPage = firstPage(hostStore.graph)
      const rect = hostStore.graph.createNode('RECTANGLE', hostPage.id, {
        width: 80,
        height: 60
      })
      hostSync.syncNodeToYjs(rect.id)

      let updateCount = 0
      let updateBytes = 0
      const trackUpdate = (update: Uint8Array) => {
        updateCount++
        updateBytes += update.byteLength
      }
      hostDoc.on('update', trackUpdate)
      for (let index = 0; index < 100; index++) hostSync.syncNodeToYjs(rect.id)
      hostDoc.off('update', trackUpdate)

      expect(updateCount).toBe(0)
      expect(updateBytes).toBe(0)
    })
  })

  test('repeated drag-like updates stay field-sized and do not echo', async () => {
    await withSyncedStores(({ hostStore, peerStore, hostSync, hostDoc, peerDoc }) => {
      const hostPage = firstPage(hostStore.graph)
      const rect = hostStore.graph.createNode('RECTANGLE', hostPage.id, {
        width: 80,
        height: 60
      })
      hostSync.syncAllNodesToYjs()
      hostSync.syncNodeToYjs(rect.id)

      let hostUpdateCount = 0
      let hostUpdateBytes = 0
      let peerUpdateCount = 0
      const trackHostUpdate = (update: Uint8Array) => {
        hostUpdateCount++
        hostUpdateBytes += update.byteLength
      }
      const trackPeerUpdate = () => {
        peerUpdateCount++
      }
      hostDoc.on('update', trackHostUpdate)
      peerDoc.on('update', trackPeerUpdate)

      for (let index = 1; index <= 100; index++) {
        hostStore.graph.updateNode(rect.id, { x: index })
        hostSync.syncNodeToYjs(rect.id)
      }

      hostDoc.off('update', trackHostUpdate)
      peerDoc.off('update', trackPeerUpdate)
      expect(getNodeOrThrow(peerStore.graph, rect.id).x).toBe(100)
      expect(hostUpdateCount).toBe(100)
      expect(peerUpdateCount).toBe(100)
      expect(hostUpdateBytes).toBeLessThan(8_000)
    })
  })

  test('queued concurrent edits converge through the official Yjs test connector', async () => {
    const connector = new TestConnector(createPRNG(526))
    const hostDoc: TestYInstance = connector.createY(1)
    const peerDoc: TestYInstance = connector.createY(2)
    connector.syncAll()

    await withSyncedStores(
      ({ hostStore, peerStore, hostSync, peerSync }) => {
        const hostPage = firstPage(hostStore.graph)
        const rect = hostStore.graph.createNode('RECTANGLE', hostPage.id, {
          width: 80,
          height: 60
        })
        hostSync.syncAllNodesToYjs()
        hostSync.syncNodeToYjs(rect.id)
        connector.flushAllMessages()
        expect(getNodeOrThrow(peerStore.graph, rect.id).type).toBe('RECTANGLE')

        hostDoc.disconnect()
        hostStore.graph.updateNode(rect.id, { x: 42 })
        hostSync.syncNodeToYjs(rect.id)
        peerStore.graph.updateNode(rect.id, { y: 24 })
        peerSync.syncNodeToYjs(rect.id)

        hostDoc.connect()
        expect(connector.flushRandomMessage()).toBe(true)
        connector.flushAllMessages()

        expect(getNodeOrThrow(hostStore.graph, rect.id)).toMatchObject({
          x: 42,
          y: 24
        })
        expect(getNodeOrThrow(peerStore.graph, rect.id)).toMatchObject({
          x: 42,
          y: 24
        })
        expect(Y.encodeStateVector(hostDoc)).toEqual(Y.encodeStateVector(peerDoc))
      },
      { hostDoc, peerDoc, connectImmediately: false }
    )
  })

  test('Screen metadata syncs add, update, delete, and old empty rooms', async () => {
    await withSyncedStores(({ hostStore, peerStore, hostSync, peerSync }) => {
      const page = firstPage(hostStore.graph)
      const frame = hostStore.graph.createNode('FRAME', page.id)
      const source = hostStore.graph.createNode('RECTANGLE', frame.id)
      hostSync.syncAllNodesToYjs()

      const model = createEmptyScreenModel()
      model.entryScreenId = 'home'
      model.screens.push({
        id: 'home',
        name: 'Home',
        route: '/',
        frameIds: [frame.id],
        defaultFrameId: frame.id,
        states: [{ id: 'home-default', name: 'Default', frameId: frame.id }]
      })
      model.interactions.push({
        id: 'show-default',
        sourceNodeId: source.id,
        trigger: { type: 'click' },
        action: {
          type: 'setScreenState',
          targetScreenId: 'home',
          targetStateId: 'home-default'
        }
      })
      model.codeBindings.push({
        designNodeId: frame.id,
        sourceFile: 'src/Home.tsx',
        symbol: 'Home'
      })
      hostStore.graph.setScreenModel(model)
      hostSync.syncScreenModelToYjs()
      expect(peerStore.graph.screenModel).toEqual(model)

      const firstScreen = model.screens[0]
      if (!firstScreen) throw new Error('Expected the Screen to be present')
      hostStore.graph.setScreenModel({
        ...model,
        screens: [
          {
            ...firstScreen,
            name: 'Start',
            states: [{ id: 'home-default', name: 'Initial', frameId: frame.id }]
          }
        ]
      })
      hostSync.syncScreenModelToYjs()
      expect(peerStore.graph.screenModel.screens[0]?.name).toBe('Start')
      expect(peerStore.graph.screenModel.interactions[0]?.action).toEqual({
        type: 'setScreenState',
        targetScreenId: 'home',
        targetStateId: 'home-default'
      })
      expect(peerStore.graph.screenModel.codeBindings).toEqual(model.codeBindings)

      hostStore.graph.setScreenModel(createEmptyScreenModel())
      hostSync.syncScreenModelToYjs()
      expect(peerStore.graph.screenModel).toEqual(createEmptyScreenModel())
      hostStore.graph.setScreenModel(model)
      hostSync.syncScreenModelToYjs()
      expect(peerStore.graph.screenModel).toEqual(model)
      expect(() => peerSync.syncScreenModelToYjs()).not.toThrow()
    })
  })

  test('syncs component-variant interactions and removes them when a target variant is deleted', async () => {
    await withSyncedStores(({ hostStore, peerStore, hostSync, hostDoc }) => {
      const page = firstPage(hostStore.graph)
      const frame = hostStore.graph.createNode('FRAME', page.id)
      const componentSet = hostStore.graph.createNode('COMPONENT_SET', page.id)
      const currentVariant = hostStore.graph.createNode('COMPONENT', componentSet.id)
      const targetVariant = hostStore.graph.createNode('COMPONENT', componentSet.id)
      hostStore.graph.createNode('RECTANGLE', currentVariant.id)
      const instance = hostStore.graph.createInstance(currentVariant.id, frame.id)
      const sourceId = instance?.childIds[0]
      if (!instance || !sourceId) throw new Error('Expected a populated component instance')
      hostSync.syncAllNodesToYjs()

      const model = createEmptyScreenModel()
      model.interactions.push({
        id: 'component-variant-toggle',
        sourceNodeId: sourceId,
        trigger: { type: 'click' },
        action: {
          type: 'setComponentVariant',
          componentInstanceId: instance.id,
          targetVariantId: targetVariant.id
        }
      })
      hostStore.graph.setScreenModel(model)
      hostSync.syncScreenModelToYjs()
      expect(peerStore.graph.screenModel.interactions).toEqual(model.interactions)

      // Simulate a legacy collaborator deleting the node without writing a V3 tombstone.
      hostDoc.getMap<Y.Map<unknown>>('nodes').delete(targetVariant.id)
      expect(hostStore.graph.screenModel.interactions).toEqual([])
      expect(peerStore.graph.screenModel.interactions).toEqual([])
      const deletedNodeIds = hostDoc
        .getMap<unknown>('screenModel')
        .get('deletedNodeIds') as Y.Map<unknown>
      expect(deletedNodeIds.get(targetVariant.id)).toBe(true)
    })
  })

  test('collaborative explicit Screen-reference deletion survives undo on an auto-pruned peer', async () => {
    const connector = new TestConnector(createPRNG(926))
    const hostDoc: TestYInstance = connector.createY(1)
    const peerDoc: TestYInstance = connector.createY(2)
    connector.syncAll()
    await withSyncedStores(
      ({ hostStore, peerStore, hostSync, peerSync }) => {
        const page = firstPage(hostStore.graph)
        const frame = hostStore.graph.createNode('FRAME', page.id)
        const source = hostStore.graph.createNode('RECTANGLE', page.id)
        hostSync.syncAllNodesToYjs()
        connector.flushAllMessages()
        const original = createEmptyScreenModel()
        original.screens.push({
          id: 'home',
          name: 'Home',
          route: '/',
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
        hostStore.graph.setScreenModel(original)
        hostSync.syncScreenModelToYjs()
        connector.flushAllMessages()
        expect(peerStore.graph.screenModel).toEqual(original)

        hostStore.graph.deleteNode(frame.id)
        peerStore.graph.setScreenModel({
          ...original,
          screens: original.screens.map((screen) => ({
            ...screen,
            states: []
          })),
          interactions: []
        })
        peerSync.syncScreenModelToYjs()
        connector.flushAllMessages()
        expect(hostStore.graph.screenModel.screens[0]?.states).toEqual([])
        expect(hostStore.graph.screenModel.interactions).toEqual([])

        hostStore.graph.restoreNodeWithId(frame.id, 'FRAME', page.id)
        const restored = restoreScreenModelReferences(
          hostStore.graph.screenModel,
          original,
          new Set([frame.id]),
          hostStore.graph.screenModelReferenceTombstones,
          hostStore.graph
        )
        expect(restored.screens[0]?.states).toEqual([])
        expect(restored.interactions).toEqual([])
      },
      { hostDoc, peerDoc, connectImmediately: false }
    )
  })

  test('migrates populated v1 Yjs Screen rooms to v3 code binding maps', async () => {
    await withSyncedStores(({ peerStore, hostDoc, peerDoc }) => {
      const root = hostDoc.getMap<unknown>('screenModel')
      const screens = new Y.Map<unknown>()
      screens.set('legacy-home', {
        id: 'legacy-home',
        name: 'Home',
        route: '/',
        frameIds: [],
        defaultFrameId: null,
        states: [{ id: 'legacy-state', name: 'Legacy' }]
      })
      hostDoc.transact(() => {
        root.set('version', 1)
        root.set('entryScreenId', 'legacy-home')
        root.set('screens', screens)
        root.set('interactions', new Y.Map<unknown>())
      })

      const disconnect = connectYDocs(hostDoc, peerDoc)
      expect(peerStore.graph.screenModel.version).toBe(3)
      expect(peerStore.graph.screenModel.screens[0]?.id).toBe('legacy-home')
      expect(peerStore.graph.screenModel.screens[0]?.states).toEqual([
        { id: 'legacy-state', name: 'Legacy' }
      ])
      expect(peerStore.graph.screenModel.codeBindings).toEqual([])
      expect(root.get('version')).toBe(3)
      expect((root.get('screenStates') as Y.Map<unknown>).has('legacy-state')).toBe(true)
      expect((root.get('screens') as Y.Map<unknown>).get('legacy-home')).toMatchObject({
        states: [],
        frameIds: []
      })
      disconnect()
    })
  })

  test('converges concurrent additions to one Screen state and frame membership', async () => {
    await withSyncedStores(
      ({ hostStore, peerStore, hostSync, peerSync, hostDoc, peerDoc }) => {
        const hostPage = firstPage(hostStore.graph)
        const hostFrame = hostStore.graph.createNode('FRAME', hostPage.id)
        const peerFrame = hostStore.graph.createNode('FRAME', hostPage.id)
        hostSync.syncAllNodesToYjs()
        const base = createEmptyScreenModel()
        base.screens.push({
          id: 'home',
          name: 'Home',
          route: '/',
          frameIds: [],
          defaultFrameId: null,
          states: []
        })
        hostStore.graph.setScreenModel(base)
        hostSync.syncScreenModelToYjs()
        connectYDocs(hostDoc, peerDoc)()

        hostStore.graph.setScreenModel({
          ...structuredClone(hostStore.graph.screenModel),
          screens: [
            {
              ...structuredClone(expectDefined(hostStore.graph.screenModel.screens[0])),
              frameIds: [hostFrame.id],
              states: [{ id: 'host-state', name: 'Host state' }]
            }
          ]
        })
        peerStore.graph.setScreenModel({
          ...structuredClone(peerStore.graph.screenModel),
          screens: [
            {
              ...structuredClone(expectDefined(peerStore.graph.screenModel.screens[0])),
              frameIds: [peerFrame.id],
              states: [{ id: 'peer-state', name: 'Peer state' }]
            }
          ]
        })
        hostSync.syncScreenModelToYjs()
        peerSync.syncScreenModelToYjs()
        connectYDocs(hostDoc, peerDoc)

        for (const store of [hostStore, peerStore]) {
          const screen = store.graph.screenModel.screens[0]
          expect(screen?.states.map((state) => state.id).sort()).toEqual([
            'host-state',
            'peer-state'
          ])
          expect(screen?.frameIds.slice().sort()).toEqual([hostFrame.id, peerFrame.id].sort())
        }
      },
      { connectImmediately: false }
    )
  })

  test('ignores malformed Screen records without blocking valid entries', async () => {
    await withSyncedStores(({ hostDoc, peerDoc, peerStore }) => {
      const root = hostDoc.getMap<unknown>('screenModel')
      const screens = new Y.Map<unknown>()
      screens.set('valid', {
        id: 'valid',
        name: 'Valid',
        route: null,
        frameIds: [],
        defaultFrameId: null,
        states: []
      })
      screens.set('duplicate', {
        id: 'valid',
        name: 'Duplicate ID',
        route: null,
        frameIds: [],
        defaultFrameId: null,
        states: []
      })
      screens.set('malformed', {
        id: 'malformed',
        name: 42,
        route: null,
        frameIds: [],
        defaultFrameId: null,
        states: []
      })
      hostDoc.transact(() => {
        root.set('version', 3)
        root.set('entryScreenId', null)
        root.set('screens', screens)
        root.set('screenStates', new Y.Map<unknown>())
        root.set('screenFrames', new Y.Map<unknown>())
        root.set('screenMembershipSchema', 1)
        root.set('interactions', new Y.Map<unknown>())
        root.set('codeBindings', new Y.Map<unknown>())
      })

      connectYDocs(hostDoc, peerDoc)
      expect(peerStore.graph.screenModel.screens.map((screen) => screen.id)).toContain('valid')
      expect(peerStore.graph.screenModel.screens).toHaveLength(1)
      expect((root.get('screens') as Y.Map<unknown>).has('malformed')).toBe(false)
    })
  })

  test('stale Screen edits cannot revive deleted state or frame references', async () => {
    await withSyncedStores(
      ({ hostStore, peerStore, hostSync, peerSync, hostDoc, peerDoc }) => {
        const page = firstPage(hostStore.graph)
        const removedFrame = hostStore.graph.createNode('FRAME', page.id)
        const retainedFrame = hostStore.graph.createNode('FRAME', page.id)
        hostSync.syncAllNodesToYjs()
        const original = createEmptyScreenModel()
        original.screens.push({
          id: 'home',
          name: 'Home',
          route: '/',
          frameIds: [removedFrame.id, retainedFrame.id],
          defaultFrameId: retainedFrame.id,
          states: [{ id: 'removed-state', name: 'Removed' }]
        })
        hostStore.graph.setScreenModel(original)
        hostSync.syncScreenModelToYjs()
        connectYDocs(hostDoc, peerDoc)()

        hostStore.graph.setScreenModel({
          ...structuredClone(hostStore.graph.screenModel),
          screens: [
            {
              ...structuredClone(expectDefined(hostStore.graph.screenModel.screens[0])),
              frameIds: [retainedFrame.id],
              states: []
            }
          ]
        })
        hostSync.syncScreenModelToYjs()
        peerStore.graph.setScreenModel({
          ...structuredClone(peerStore.graph.screenModel),
          screens: [
            {
              ...structuredClone(expectDefined(peerStore.graph.screenModel.screens[0])),
              name: 'Edited while offline',
              states: [
                ...structuredClone(expectDefined(peerStore.graph.screenModel.screens[0]).states),
                { id: 'new-state', name: 'New' }
              ]
            }
          ]
        })
        peerSync.syncScreenModelToYjs()
        const reconnect = connectYDocs(hostDoc, peerDoc)

        for (const store of [hostStore, peerStore]) {
          const screen = store.graph.screenModel.screens[0]
          expect(screen?.states.map((state) => state.id)).toEqual(['new-state'])
          expect(screen?.frameIds).toEqual([retainedFrame.id])
        }
        reconnect()

        const restored = structuredClone(hostStore.graph.screenModel)
        expectDefined(restored.screens[0]).frameIds.unshift(removedFrame.id)
        expectDefined(restored.screens[0]).states.push({
          id: 'removed-state',
          name: 'Restored'
        })
        hostStore.graph.setScreenModel(restored)
        hostSync.syncScreenModelToYjs()
        expect(hostStore.graph.screenModelReferenceTombstones.stateIds.has('removed-state')).toBe(
          false
        )
        expect(
          hostStore.graph.screenModelReferenceTombstones.frameMembershipIds.has(
            JSON.stringify(['home', removedFrame.id])
          )
        ).toBe(false)
        connectYDocs(hostDoc, peerDoc)
        expect(peerStore.graph.screenModel.screens[0]?.states.map((state) => state.id)).toContain(
          'removed-state'
        )
        expect(peerStore.graph.screenModel.screens[0]?.frameIds).toContain(removedFrame.id)
      },
      { connectImmediately: false }
    )
  })

  test('concurrent Screen delete and new interaction converge without dangling targets', async () => {
    await withSyncedStores(
      ({ hostStore, peerStore, hostSync, peerSync, hostDoc, peerDoc }) => {
        const page = firstPage(hostStore.graph)
        const frame = hostStore.graph.createNode('FRAME', page.id)
        const source = hostStore.graph.createNode('RECTANGLE', frame.id)
        hostSync.syncAllNodesToYjs()
        const initial = createEmptyScreenModel()
        initial.entryScreenId = 'target'
        initial.screens.push({
          id: 'target',
          name: 'Target',
          route: null,
          frameIds: [frame.id],
          defaultFrameId: frame.id,
          states: []
        })
        hostStore.graph.setScreenModel(initial)
        hostSync.syncScreenModelToYjs()
        const disconnectInitial = connectYDocs(hostDoc, peerDoc)
        expect(peerStore.graph.screenModel.screens).toHaveLength(1)

        disconnectInitial()
        hostStore.graph.setScreenModel(createEmptyScreenModel())
        hostSync.syncScreenModelToYjs()
        const competing = structuredClone(peerStore.graph.screenModel)
        competing.interactions.push({
          id: 'late-link',
          sourceNodeId: source.id,
          trigger: { type: 'click' },
          action: { type: 'navigate', targetScreenId: 'target' }
        })
        peerStore.graph.setScreenModel(competing)
        peerSync.syncScreenModelToYjs()
        connectYDocs(hostDoc, peerDoc)

        expect(hostStore.graph.screenModel.screens).toHaveLength(0)
        expect(peerStore.graph.screenModel.screens).toHaveLength(0)
        expect(hostStore.graph.screenModel.interactions).toHaveLength(0)
        expect(peerStore.graph.screenModel.interactions).toHaveLength(0)
      },
      { connectImmediately: false }
    )
  })

  test('concurrent Screen-state deletion removes only interactions that target the deleted state', async () => {
    await withSyncedStores(
      ({ hostStore, peerStore, hostSync, peerSync, hostDoc, peerDoc }) => {
        const page = firstPage(hostStore.graph)
        const frame = hostStore.graph.createNode('FRAME', page.id)
        const source = hostStore.graph.createNode('RECTANGLE', frame.id)
        hostSync.syncAllNodesToYjs()
        const initial = createEmptyScreenModel()
        initial.entryScreenId = 'home'
        initial.screens.push({
          id: 'home',
          name: 'Home',
          route: '/',
          frameIds: [frame.id],
          defaultFrameId: frame.id,
          states: [{ id: 'empty-state', name: 'Empty', frameId: frame.id }]
        })
        const initialScreen = initial.screens[0]
        if (!initialScreen) throw new Error('Expected the Home Screen to be present')
        hostStore.graph.setScreenModel(initial)
        hostSync.syncScreenModelToYjs()
        const disconnectInitial = connectYDocs(hostDoc, peerDoc)
        expect(peerStore.graph.screenModel.screens[0]?.states).toHaveLength(1)

        disconnectInitial()
        hostStore.graph.setScreenModel({
          ...initial,
          screens: [{ ...initialScreen, states: [] }]
        })
        hostSync.syncScreenModelToYjs()
        const competing = structuredClone(peerStore.graph.screenModel)
        competing.interactions.push({
          id: 'late-state-action',
          sourceNodeId: source.id,
          trigger: { type: 'click' },
          action: {
            type: 'setScreenState',
            targetScreenId: 'home',
            targetStateId: 'empty-state'
          }
        })
        peerStore.graph.setScreenModel(competing)
        peerSync.syncScreenModelToYjs()
        connectYDocs(hostDoc, peerDoc)

        expect(hostStore.graph.screenModel.screens).toHaveLength(1)
        expect(peerStore.graph.screenModel.screens).toHaveLength(1)
        expect(hostStore.graph.screenModel.screens[0]?.states).toHaveLength(0)
        expect(peerStore.graph.screenModel.screens[0]?.states).toHaveLength(0)
        expect(hostStore.graph.screenModel.interactions).toHaveLength(0)
        expect(peerStore.graph.screenModel.interactions).toHaveLength(0)
      },
      { connectImmediately: false }
    )
  })

  test('concurrent node deletion removes late interactions and bindings for that node', async () => {
    await withSyncedStores(
      ({ hostStore, peerStore, hostSync, peerSync, hostDoc, peerDoc }) => {
        const page = firstPage(hostStore.graph)
        const frame = hostStore.graph.createNode('FRAME', page.id)
        const source = hostStore.graph.createNode('RECTANGLE', frame.id)
        hostSync.syncAllNodesToYjs()
        const initial = createEmptyScreenModel()
        initial.entryScreenId = 'home'
        initial.screens.push({
          id: 'home',
          name: 'Home',
          route: '/',
          frameIds: [frame.id],
          defaultFrameId: frame.id,
          states: []
        })
        initial.interactions.push({
          id: 'original-link',
          sourceNodeId: source.id,
          trigger: { type: 'click' },
          action: { type: 'back' }
        })
        initial.codeBindings.push({
          designNodeId: source.id,
          sourceFile: 'src/Home.tsx',
          symbol: 'Home'
        })
        hostStore.graph.setScreenModel(initial)
        hostSync.syncScreenModelToYjs()
        const disconnectInitial = connectYDocs(hostDoc, peerDoc)
        expect(peerStore.graph.screenModel.screens).toHaveLength(1)
        expect(peerStore.graph.screenModel.interactions).toEqual(initial.interactions)
        expect(peerStore.graph.screenModel.codeBindings).toEqual(initial.codeBindings)

        disconnectInitial()
        const unbindGraph = bindCollabGraphEvents({
          store: hostStore,
          getYdoc: () => hostDoc,
          getYnodes: () => hostDoc.getMap<Y.Map<unknown>>('nodes'),
          getYscreenModel: () => hostDoc.getMap<unknown>('screenModel'),
          getSuppressGraphSync: () => false,
          setSuppressYjsEvents: () => undefined,
          syncNodeToYjs: hostSync.syncNodeToYjs,
          restoreNodeToYjs: hostSync.restoreNodeToYjs,
          syncScreenModelToYjs: hostSync.syncScreenModelToYjs
        })
        hostStore.graph.deleteNode(source.id)
        const tombstonesAfterDelete = hostDoc
          .getMap<unknown>('screenModel')
          .get('deletedNodeIds') as Y.Map<unknown>
        expect(tombstonesAfterDelete.has(source.id)).toBe(true)
        const competing = structuredClone(peerStore.graph.screenModel)
        competing.interactions.push({
          id: 'late-node-link',
          sourceNodeId: source.id,
          trigger: { type: 'click' },
          action: { type: 'back' }
        })
        competing.codeBindings.push({
          designNodeId: source.id,
          sourceFile: 'src/Deleted.tsx',
          symbol: 'Deleted'
        })
        competing.screens.push({
          id: 'late-orphan-screen',
          name: 'Late orphan',
          route: null,
          frameIds: [source.id],
          defaultFrameId: source.id,
          states: [{ id: 'late-orphan-state', name: 'Orphan', frameId: source.id }]
        })
        competing.interactions.push({
          id: 'late-orphan-state-action',
          sourceNodeId: frame.id,
          trigger: { type: 'click' },
          action: {
            type: 'setScreenState',
            targetScreenId: 'late-orphan-screen',
            targetStateId: 'late-orphan-state'
          }
        })
        peerStore.graph.setScreenModel(competing)
        peerSync.syncScreenModelToYjs()
        connectYDocs(hostDoc, peerDoc)

        expect(hostStore.graph.screenModel.screens).toHaveLength(2)
        expect(peerStore.graph.screenModel.screens).toHaveLength(2)
        expect(hostStore.graph.screenModel.screens[1]).toMatchObject({
          id: 'late-orphan-screen',
          frameIds: [],
          defaultFrameId: null,
          states: []
        })
        expect(peerStore.graph.screenModel.screens[1]).toMatchObject({
          id: 'late-orphan-screen',
          frameIds: [],
          defaultFrameId: null,
          states: []
        })
        expect(hostStore.graph.screenModel.interactions).toHaveLength(0)
        expect(peerStore.graph.screenModel.interactions).toHaveLength(0)
        expect(hostStore.graph.screenModel.codeBindings).toHaveLength(0)
        expect(peerStore.graph.screenModel.codeBindings).toHaveLength(0)

        const tombstonesAfterMerge = hostDoc
          .getMap<unknown>('screenModel')
          .get('deletedNodeIds') as Y.Map<unknown>
        expect(tombstonesAfterMerge.has(source.id)).toBe(true)

        // Even an ID reused by a stale/imported node must not clear its durable tombstone.
        hostStore.graph.createNodeWithId(source.id, 'RECTANGLE', frame.id)
        hostSync.syncNodeToYjs(source.id)
        const tombstonesAfterReuse = hostDoc
          .getMap<unknown>('screenModel')
          .get('deletedNodeIds') as Y.Map<unknown>
        expect(tombstonesAfterReuse.has(source.id)).toBe(true)
        const reusedIdModel = structuredClone(hostStore.graph.screenModel)
        reusedIdModel.interactions.push({
          id: 'reused-id-link',
          sourceNodeId: source.id,
          trigger: { type: 'click' },
          action: { type: 'back' }
        })
        reusedIdModel.codeBindings.push({
          designNodeId: source.id,
          sourceFile: 'src/Reused.tsx',
          symbol: 'Reused'
        })
        hostStore.graph.setScreenModel(reusedIdModel)
        hostSync.syncScreenModelToYjs()

        expect(hostStore.graph.screenModel.interactions).toHaveLength(0)
        expect(peerStore.graph.screenModel.interactions).toHaveLength(0)
        expect(hostStore.graph.screenModel.codeBindings).toHaveLength(0)
        expect(peerStore.graph.screenModel.codeBindings).toHaveLength(0)

        hostStore.graph.deleteNode(source.id)
        hostStore.graph.restoreNodeWithId(source.id, 'RECTANGLE', frame.id, source)
        hostStore.graph.setScreenModel(
          restoreScreenModelReferences(hostStore.graph.screenModel, initial, new Set([source.id]))
        )
        hostSync.syncScreenModelToYjs()

        expect(hostStore.graph.screenModel.interactions).toEqual(initial.interactions)
        expect(peerStore.graph.screenModel.interactions).toEqual(initial.interactions)
        expect(hostStore.graph.screenModel.codeBindings).toEqual(initial.codeBindings)
        expect(peerStore.graph.screenModel.codeBindings).toEqual(initial.codeBindings)
        expect(hostStore.graph.screenModel.screens.map((screen) => screen.id)).toContain(
          'late-orphan-screen'
        )
        expect(peerStore.graph.screenModel.screens.map((screen) => screen.id)).toContain(
          'late-orphan-screen'
        )
        const deletedNodeIds = hostDoc
          .getMap<unknown>('screenModel')
          .get('deletedNodeIds') as Y.Map<unknown>
        expect(deletedNodeIds.has(source.id)).toBe(false)
        unbindGraph()
      },
      { connectImmediately: false }
    )
  })

  test('explicit opaque FIG metadata reset propagates with the Screen model', async () => {
    await withSyncedStores(({ hostStore, peerStore, hostSync }) => {
      for (const store of [hostStore, peerStore]) {
        store.graph.figMetadata = { openPencil: { version: 99, future: true } }
        store.graph.figMetadataHasOpaqueScreenModel = true
      }
      hostStore.graph.resetScreenModelMetadataEnvelope()
      const model = createEmptyScreenModel()
      model.screens.push({
        id: 'new-home',
        name: 'New Home',
        route: '/',
        frameIds: [],
        defaultFrameId: null,
        states: []
      })
      model.entryScreenId = 'new-home'
      hostStore.graph.setScreenModel(model)
      hostSync.syncScreenModelToYjs()

      expect(peerStore.graph.figMetadataHasOpaqueScreenModel).toBe(false)
      expect(peerStore.graph.figMetadata.openPencil).toBeUndefined()
      expect(peerStore.graph.screenModel).toEqual(model)
      expect(peerStore.graph.screenModelMetadataResetVersion).toBe(1)
    })
  })

  test('keeps Screen references when the model arrives before its nodes', async () => {
    await withSyncedStores(({ hostStore, peerStore, hostSync, peerSync, hostDoc, peerDoc }) => {
      const page = firstPage(hostStore.graph)
      const frame = hostStore.graph.createNode('FRAME', page.id)
      const source = hostStore.graph.createNode('RECTANGLE', frame.id)
      const componentSet = hostStore.graph.createNode('COMPONENT_SET', page.id)
      const currentVariant = hostStore.graph.createNode('COMPONENT', componentSet.id)
      const targetVariant = hostStore.graph.createNode('COMPONENT', componentSet.id)
      hostStore.graph.createNode('RECTANGLE', currentVariant.id)
      const instance = hostStore.graph.createInstance(currentVariant.id, frame.id)
      const instanceSourceId = instance?.childIds[0]
      if (!instance || !instanceSourceId) throw new Error('Expected a populated component instance')
      const model = createEmptyScreenModel()
      model.screens.push({
        id: 'ordered-home',
        name: 'Home',
        route: '/',
        frameIds: [frame.id],
        defaultFrameId: frame.id,
        states: []
      })
      model.interactions.push({
        id: 'ordered-link',
        sourceNodeId: source.id,
        trigger: { type: 'click' },
        action: { type: 'back' }
      })
      model.interactions.push({
        id: 'ordered-variant-link',
        sourceNodeId: instanceSourceId,
        trigger: { type: 'click' },
        action: {
          type: 'setComponentVariant',
          componentInstanceId: instance.id,
          targetVariantId: targetVariant.id
        }
      })
      hostStore.graph.setScreenModel(model)
      hostSync.syncScreenModelToYjs()
      const stateBeforeNodes = Y.encodeStateVector(hostDoc)
      const screenModelUpdate = Y.encodeStateAsUpdate(hostDoc)
      hostSync.syncAllNodesToYjs()
      const nodesUpdate = Y.encodeStateAsUpdate(hostDoc, stateBeforeNodes)
      Y.applyUpdate(peerDoc, screenModelUpdate)
      expect(peerStore.graph.screenModel.screens[0]?.frameIds).toEqual([frame.id])
      expect(peerStore.graph.screenModel.interactions).toEqual(model.interactions)

      Y.applyUpdate(peerDoc, nodesUpdate)
      expect(peerStore.graph.getNode(frame.id)?.type).toBe('FRAME')
      expect(peerStore.graph.getNode(source.id)?.type).toBe('RECTANGLE')
      expect(peerStore.graph.getNode(instance.id)?.type).toBe('INSTANCE')
      expect(peerStore.graph.screenModel).toEqual(model)
      peerSync.syncScreenModelToYjs()
    })
  })

  test('image fills sync image bytes', async () => {
    await withSyncedStores(({ hostStore, peerStore, hostSync }) => {
      const hostPage = firstPage(hostStore.graph)
      const imageHash = 'image-hash'
      const imageFill: Fill = {
        type: 'IMAGE',
        color: { r: 0, g: 0, b: 0, a: 1 },
        opacity: 1,
        visible: true,
        imageHash,
        imageScaleMode: 'FILL'
      }
      const rect = hostStore.graph.createNode('RECTANGLE', hostPage.id, {
        fills: [imageFill]
      })
      hostStore.graph.images.set(imageHash, new Uint8Array([9, 8, 7]))

      hostSync.syncNodeToYjs(rect.id)

      expect(
        Array.from(expectDefined(peerStore.graph.images.get(imageHash), 'peer image'))
      ).toEqual([9, 8, 7])
    })
  })

  test('synced node does not crash the visual-bounds helper', () => {
    const host = new SceneGraph()
    const hostPage = firstPage(host)
    const ellipse = host.createNode('ELLIPSE', hostPage.id, {
      width: 120,
      height: 90
    })

    const ynodes = seedHostIntoYjs(host)
    const peer = new SceneGraph()
    for (const id of ynodes.keys()) {
      applyYnodeToGraph(peer, id, expectDefined(ynodes.get(id), `ynode ${id}`))
    }

    const peerEllipse = getNodeOrThrow(peer, ellipse.id)
    expect(() =>
      nodeVisualBounds(peerEllipse, (id) => {
        const n = peer.getNode(id)
        return { x: n?.x ?? 0, y: n?.y ?? 0 }
      })
    ).not.toThrow()
  })
})
