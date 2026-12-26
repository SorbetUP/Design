import { describe, expect, test } from 'bun:test'

import { createEditor } from '@open-pencil/core/editor'
import { computeAllLayouts } from '@open-pencil/core/layout'
import { createEmptyScreenModel } from '@open-pencil/scene-graph'

import { getNodeOrThrow } from '#tests/helpers/assert'
import { autoFrame, rect } from '#tests/helpers/layout'

describe('deleteSelected', () => {
  test('reflows fixed vertical auto-layout siblings', () => {
    const editor = createEditor()
    const page = editor.state.currentPageId
    const frame = autoFrame(editor.graph, page, {
      layoutMode: 'VERTICAL',
      width: 300,
      height: 300,
      itemSpacing: 0
    })
    rect(editor.graph, frame.id, 300, 40)
    const body = rect(editor.graph, frame.id, 300, 100, { layoutGrow: 1 })
    const footerA = rect(editor.graph, frame.id, 300, 40)
    const footerB = rect(editor.graph, frame.id, 300, 40)
    computeAllLayouts(editor.graph, page)

    editor.select([footerB.id])
    editor.deleteSelected()

    expect(getNodeOrThrow(editor.graph, body.id).height).toBe(220)
    expect(getNodeOrThrow(editor.graph, footerA.id).y).toBe(260)
  })

  test('undo restores Screen ownership and interactions with deleted frame/source nodes', () => {
    const editor = createEditor()
    const page = editor.state.currentPageId
    const frame = editor.graph.createNode('FRAME', page, { name: 'Home' })
    const button = editor.graph.createNode('RECTANGLE', frame.id, { name: 'Continue' })
    const model = createEmptyScreenModel()
    model.screens.push({
      id: 'home',
      name: 'Home',
      route: '/',
      frameIds: [frame.id],
      defaultFrameId: frame.id,
      states: []
    })
    model.interactions.push({
      id: 'continue',
      sourceNodeId: button.id,
      trigger: { type: 'click' },
      action: { type: 'back' }
    })
    editor.graph.setScreenModel(model)

    editor.select([frame.id])
    editor.deleteSelected()
    expect(editor.graph.screenModel.screens[0]?.frameIds).toEqual([])
    expect(editor.graph.screenModel.interactions).toEqual([])

    editor.undo.undo()
    expect(editor.graph.screenModel).toEqual(model)
    expect(editor.graph.getNode(frame.id)).toBeDefined()
    expect(editor.graph.getNode(button.id)).toBeDefined()
  })
})
