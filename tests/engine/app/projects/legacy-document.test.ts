import { describe, expect, test } from 'bun:test'

import { createEmptyScreenModel, SceneGraph } from '@open-pencil/scene-graph'

import { createEditorStore } from '@/app/editor/session/create'
import { restoreLegacyDocument } from '@/app/projects/legacy-document'

/** The JSON format projects were saved in before they became `.fig` files. */
function legacyDocumentOf(store: ReturnType<typeof createEditorStore>) {
  return {
    version: 1 as const,
    snapshot: [...store.snapshotPage().entries()],
    images: [] as [string, string][],
    screenModel: structuredClone(store.graph.screenModel)
  }
}

describe('project document Screen metadata', () => {
  test('replaces the previous project Screen model when loading a saved project', () => {
    const sourceGraph = new SceneGraph()
    const sourcePage = sourceGraph.getPages()[0]
    if (!sourcePage) throw new Error('Expected source page')
    const frame = sourceGraph.createNode('FRAME', sourcePage.id)
    const sourceModel = createEmptyScreenModel()
    sourceModel.entryScreenId = 'saved-home'
    sourceModel.screens.push({
      id: 'saved-home',
      name: 'Saved Home',
      route: '/',
      frameIds: [frame.id],
      defaultFrameId: frame.id,
      states: []
    })
    sourceGraph.setScreenModel(sourceModel)
    const sourceStore = createEditorStore(sourceGraph)
    const document = legacyDocumentOf(sourceStore)

    const targetGraph = new SceneGraph()
    const previousModel = createEmptyScreenModel()
    previousModel.screens.push({
      id: 'previous-project',
      name: 'Previous Project',
      route: null,
      frameIds: [],
      defaultFrameId: null,
      states: []
    })
    targetGraph.setScreenModel(previousModel)
    const targetStore = createEditorStore(targetGraph)

    expect(restoreLegacyDocument(targetStore, document)).toBe(true)
    expect(targetStore.graph.screenModel).toEqual(sourceModel)

    sourceStore.preparationController.dispose()
    targetStore.preparationController.dispose()
  })

  test('legacy project documents without Screen metadata reset to an empty model', () => {
    const sourceStore = createEditorStore(new SceneGraph())
    const { screenModel: _screenModel, ...legacyDocument } = legacyDocumentOf(sourceStore)
    const targetStore = createEditorStore(new SceneGraph())
    const previousModel = createEmptyScreenModel()
    previousModel.screens.push({
      id: 'previous-project',
      name: 'Previous Project',
      route: null,
      frameIds: [],
      defaultFrameId: null,
      states: []
    })
    targetStore.graph.setScreenModel(previousModel)

    expect(restoreLegacyDocument(targetStore, legacyDocument)).toBe(true)
    expect(targetStore.graph.screenModel).toEqual(createEmptyScreenModel())

    sourceStore.preparationController.dispose()
    targetStore.preparationController.dispose()
  })
})
