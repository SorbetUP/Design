import { describe, expect, it, setDefaultTimeout } from 'bun:test'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { unzipSync, zipSync } from 'fflate'

import { exportFigFile, parseFigFile } from '@open-pencil/core'
import { parseFigBuffer } from '@open-pencil/fig'
import { createEmptyScreenModel, SceneGraph } from '@open-pencil/scene-graph'

import { populateAllLazyFigImportRoots } from '#core/kiwi/fig/lazy-import'
import { createFigMetadataJSON, parseFigMetadata } from '#core/kiwi/fig/metadata'

interface FixtureMetadata {
  [key: string]: unknown
}

interface SavedScreenMetadata {
  openPencil: { screenModel: { version: number; codeBindings: unknown[] } }
}

interface SavedOpaqueMetadata {
  openPencil?: unknown
  vendor?: string
}

const FIXTURE_PATH = resolve(import.meta.dir, '../../../../fixtures/gold-preview.fig')
setDefaultTimeout(60_000)

describe('Screen metadata FIG round-trip', () => {
  it('remaps component-variant action node IDs through FIG metadata export and import', () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    if (!page) throw new Error('Expected a page')
    const frame = graph.createNode('FRAME', page.id)
    const componentSet = graph.createNode('COMPONENT_SET', page.id)
    const currentVariant = graph.createNode('COMPONENT', componentSet.id)
    const targetVariant = graph.createNode('COMPONENT', componentSet.id)
    graph.createNode('RECTANGLE', currentVariant.id, { name: 'Toggle' })
    const instance = graph.createInstance(currentVariant.id, frame.id)
    const source = instance?.childIds[0]
    if (!instance || !source) throw new Error('Expected a populated component instance')

    const model = createEmptyScreenModel()
    model.interactions.push({
      id: 'change-variant',
      sourceNodeId: source,
      trigger: { type: 'click' },
      action: {
        type: 'setComponentVariant',
        componentInstanceId: instance.id,
        targetVariantId: targetVariant.id
      }
    })
    graph.setScreenModel(model)
    for (const node of graph.getAllNodes()) node.source.id = `fig:${node.id}`

    const exported = createFigMetadataJSON(graph, (nodeId) => `fig:${nodeId}`)
    const imported = parseFigMetadata(exported, graph)

    expect(imported.diagnostics).toEqual([])
    expect(imported.screenModel.interactions[0]).toEqual(model.interactions[0])
  })

  it('migrates a valid v1 Screen envelope and rewrites it with v3 code bindings', async () => {
    const archiveEntries = unzipSync(new Uint8Array(readFileSync(FIXTURE_PATH)))
    const metadata = JSON.parse(
      new TextDecoder().decode(archiveEntries['meta.json'])
    ) as FixtureMetadata
    const graph = await parseFigFile(new Uint8Array(readFileSync(FIXTURE_PATH)).buffer)
    const frame = graph
      .getPages()
      .flatMap((page) => graph.getChildren(page.id))
      .find((node) => node.type === 'FRAME')
    if (!frame) throw new Error('Expected a root frame in the Figma fixture')
    metadata.openPencil = {
      version: 1,
      screenModel: {
        version: 1,
        entryScreenId: 'legacy-home',
        screens: [
          {
            id: 'legacy-home',
            name: 'Home',
            route: '/',
            frameIds: [frame.source.id],
            defaultFrameId: frame.source.id,
            states: []
          }
        ],
        interactions: []
      }
    }
    archiveEntries['meta.json'] = new TextEncoder().encode(JSON.stringify(metadata))

    const migrated = await parseFigFile(zipSync(archiveEntries).buffer)
    expect(migrated.screenModel.version).toBe(3)
    expect(migrated.screenModel.codeBindings).toEqual([])
    const migratedFrameId = migrated.screenModel.screens[0]?.frameIds[0]
    expect(migrated.getNode(migratedFrameId ?? '')?.type).toBe('FRAME')

    const saved = await exportFigFile(migrated)
    const savedMetadata = JSON.parse(
      parseFigBuffer(saved.buffer.slice(0)).metaJSON ?? '{}'
    ) as SavedScreenMetadata
    expect(savedMetadata.openPencil.screenModel.version).toBe(3)
    expect(savedMetadata.openPencil.screenModel.codeBindings).toEqual([])
  })

  it('preserves foreign metadata and Screen model through an edited Figma fixture', async () => {
    const archiveEntries = unzipSync(new Uint8Array(readFileSync(FIXTURE_PATH)))
    const metadata = JSON.parse(
      new TextDecoder().decode(archiveEntries['meta.json'])
    ) as FixtureMetadata
    metadata.vendorExtension = { keep: true }
    metadata.customLabel = 'preserve me'
    archiveEntries['meta.json'] = new TextEncoder().encode(JSON.stringify(metadata))
    const fixture = zipSync(archiveEntries)
    const graph = await parseFigFile(fixture.buffer)
    const frame = graph
      .getPages()
      .flatMap((page) => graph.getChildren(page.id))
      .find((node) => node.type === 'FRAME')
    if (!frame) throw new Error('Expected a root frame in the Figma fixture')

    const screenModel = createEmptyScreenModel()
    screenModel.entryScreenId = 'screen-home'
    screenModel.screens.push({
      id: 'screen-home',
      name: 'Home',
      route: '/',
      frameIds: [frame.id],
      defaultFrameId: frame.id,
      states: []
    })
    screenModel.codeBindings.push({
      designNodeId: frame.id,
      sourceFile: 'src/screens/Home.tsx',
      symbol: 'HomeScreen',
      runtimeSelector: '[data-op-node="home-root"]'
    })
    graph.setScreenModel(screenModel)

    const exported = await exportFigFile(graph)
    const archive = parseFigBuffer(exported.buffer.slice(0))
    const exportedMetadata = JSON.parse(archive.metaJSON ?? '{}') as FixtureMetadata
    const restored = await parseFigFile(exported.buffer.slice(0))

    expect(exportedMetadata.vendorExtension).toEqual({ keep: true })
    expect(exportedMetadata.customLabel).toBe('preserve me')
    expect(restored.screenModel.entryScreenId).toBe('screen-home')
    expect(restored.screenModel.screens[0]).toMatchObject({
      id: 'screen-home',
      name: 'Home',
      route: '/'
    })
    const restoredFrameId = restored.screenModel.screens[0]?.frameIds[0]
    expect(restored.screenModel.screens[0]?.defaultFrameId).toBe(restoredFrameId)
    expect(restored.screenModel.codeBindings[0]).toMatchObject({
      designNodeId: restoredFrameId,
      sourceFile: 'src/screens/Home.tsx',
      symbol: 'HomeScreen'
    })
    expect(restored.getNode(restoredFrameId ?? '')?.type).toBe('FRAME')
    expect(restored.figMetadata.vendorExtension).toEqual({ keep: true })
  })

  it('retains references to later pages during lazy import, population, and save', async () => {
    const fixture = new Uint8Array(readFileSync(FIXTURE_PATH))
    const fullGraph = await parseFigFile(fixture.buffer)
    fullGraph.addPage('Second Page')
    const laterPage = fullGraph.addPage('Third Page')
    const frame = fullGraph.createNode('FRAME', laterPage.id, { name: 'Later root frame' })
    const source = fullGraph.createNode('RECTANGLE', frame.id, { name: 'Lazy interaction source' })

    const screenModel = createEmptyScreenModel()
    screenModel.entryScreenId = 'screen-later'
    screenModel.screens.push({
      id: 'screen-later',
      name: 'Later page',
      route: '/later',
      frameIds: [frame.id],
      defaultFrameId: frame.id,
      states: [{ id: 'later-default', name: 'default', frameId: frame.id }]
    })
    screenModel.interactions.push({
      id: 'interaction-later',
      sourceNodeId: source.id,
      trigger: { type: 'click' },
      action: {
        type: 'setScreenState',
        targetScreenId: 'screen-later',
        targetStateId: 'later-default'
      }
    })
    fullGraph.setScreenModel(screenModel)
    const exported = await exportFigFile(fullGraph)

    const lazyGraph = await parseFigFile(exported.buffer.slice(0), { populate: 'first-page' })
    const laterScreen = lazyGraph.screenModel.screens[0]
    const frameId = laterScreen?.frameIds[0]
    const sourceNodeId = lazyGraph.screenModel.interactions[0]?.sourceNodeId
    expect(frameId).toBeDefined()
    expect(lazyGraph.getNode(frameId ?? '')?.type).toBe('FRAME')
    expect(sourceNodeId).toBeDefined()
    expect(lazyGraph.getNode(sourceNodeId ?? '')?.type).toBe('RECTANGLE')

    populateAllLazyFigImportRoots(lazyGraph)
    expect(lazyGraph.getNode(frameId ?? '')?.type).toBe('FRAME')
    expect(lazyGraph.getNode(sourceNodeId ?? '')?.type).toBe('RECTANGLE')
    expect(lazyGraph.screenModel.screens[0]?.states[0]?.frameId).toBe(frameId)

    const savedAgain = await exportFigFile(lazyGraph)
    const reopened = await parseFigFile(savedAgain.buffer.slice(0))
    const reopenedFrameId = reopened.screenModel.screens[0]?.frameIds[0]
    expect(reopened.getNode(reopenedFrameId ?? '')?.type).toBe('FRAME')
    const reopenedSourceId = reopened.screenModel.interactions[0]?.sourceNodeId
    expect(reopened.getNode(reopenedSourceId ?? '')?.type).toBe('RECTANGLE')
    expect(reopened.screenModel.interactions[0]?.action).toEqual({
      type: 'setScreenState',
      targetScreenId: 'screen-later',
      targetStateId: 'later-default'
    })
  })

  it('preserves unsupported and malformed OpenPencil envelopes after document edits', async () => {
    const envelopes = [
      { version: 99, futurePayload: { keep: true } },
      { version: 1, screenModel: { version: 1, malformed: true } }
    ]
    for (const envelope of envelopes) {
      const graph = await parseFigFile(
        await exportFigFile(
          Object.assign(new SceneGraph(), { figMetadata: { vendor: 'keep', openPencil: envelope } })
        )
      )
      const page = graph.getPages()[0]
      if (!page) throw new Error('Expected a page')
      graph.updateNode(page.id, { name: 'Edited after import' })
      const saved = await exportFigFile(graph)
      const savedMetadata = JSON.parse(
        parseFigBuffer(saved.buffer.slice(0)).metaJSON ?? '{}'
      ) as SavedOpaqueMetadata

      expect(savedMetadata.openPencil).toEqual(envelope)
      expect(savedMetadata.vendor).toBe('keep')
    }
  })

  it('preserves a valid v1 envelope with stale graph references until explicitly reset', async () => {
    const staleEnvelope = {
      version: 1,
      screenModel: {
        version: 1,
        entryScreenId: 'screen-stale',
        screens: [
          {
            id: 'screen-stale',
            name: 'Stale reference',
            frameIds: ['missing-frame-guid'],
            defaultFrameId: 'missing-frame-guid',
            states: []
          }
        ],
        interactions: []
      }
    }
    const archiveEntries = unzipSync(new Uint8Array(readFileSync(FIXTURE_PATH)))
    const metadata = JSON.parse(
      new TextDecoder().decode(archiveEntries['meta.json'])
    ) as FixtureMetadata
    metadata.openPencil = staleEnvelope
    archiveEntries['meta.json'] = new TextEncoder().encode(JSON.stringify(metadata))
    const graph = await parseFigFile(zipSync(archiveEntries).buffer)
    expect(graph.screenModel.screens).toHaveLength(0)

    const page = graph.getPages()[0]
    if (!page) throw new Error('Expected a page')
    graph.updateNode(page.id, { name: 'Unrelated edit' })
    const savedBeforeReset = await exportFigFile(graph)
    const beforeResetMetadata = JSON.parse(
      parseFigBuffer(savedBeforeReset.buffer.slice(0)).metaJSON ?? '{}'
    ) as FixtureMetadata
    expect(beforeResetMetadata.openPencil).toEqual(staleEnvelope)

    graph.resetScreenModelMetadataEnvelope()
    graph.setScreenModel(createEmptyScreenModel())
    const savedAfterReset = await exportFigFile(graph)
    const afterResetMetadata = JSON.parse(
      parseFigBuffer(savedAfterReset.buffer.slice(0)).metaJSON ?? '{}'
    ) as FixtureMetadata
    expect(afterResetMetadata.openPencil).toEqual({
      version: 1,
      screenModel: createEmptyScreenModel()
    })
  })
})
