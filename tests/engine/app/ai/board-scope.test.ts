import { describe, expect, test } from 'bun:test'

import { SceneGraph } from '@open-pencil/scene-graph'

import {
  filterBoardScopedToolResult,
  prepareBoardScopedToolArgs,
  rememberAgentBoard
} from '@/app/ai/board-scope'
import { createEditorStore } from '@/app/editor/session/create'

describe('AI board scope', () => {
  test('defaults render-style creation to the selected board', () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    const board = graph.createNode('FRAME', page.id, { name: 'Board' })
    const store = createEditorStore(graph)
    store.select([board.id])

    expect(
      prepareBoardScopedToolArgs(store, { name: 'render', mutates: true }, { jsx: '<Frame />' })
    ).toMatchObject({ parent_id: board.id })
  })

  test('protects a selected frame from render replacement', () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    const board = graph.createNode('FRAME', page.id, { name: 'Board' })
    const store = createEditorStore(graph)
    store.select([board.id])

    expect(() =>
      prepareBoardScopedToolArgs(
        store,
        { name: 'render', mutates: true },
        { replace_id: board.id, jsx: '<Frame />' }
      )
    ).toThrow('Do not replace a selected or @-mentioned node')
  })

  test('rejects references to page-level freeform nodes', () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    const board = graph.createNode('FRAME', page.id, { name: 'Board' })
    const freeform = graph.createNode('SECTION', page.id, { name: 'Freeform' })
    const store = createEditorStore(graph)
    store.select([board.id])

    expect(() =>
      prepareBoardScopedToolArgs(store, { name: 'set_fill', mutates: true }, { id: freeform.id })
    ).toThrow('outside the active board')
  })

  test('requires an unambiguous board for new AI content', () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    graph.createNode('FRAME', page.id, { name: 'Board' })
    const store = createEditorStore(graph)

    expect(() =>
      prepareBoardScopedToolArgs(store, { name: 'create_shape', mutates: true }, { type: 'FRAME' })
    ).toThrow('Select exactly one interface board')
  })

  test('filters page tree payloads to board nodes', () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    const board = graph.createNode('FRAME', page.id, { name: 'Board' })
    const boardChild = graph.createNode('TEXT', board.id, { name: 'Inside' })
    const freeform = graph.createNode('SECTION', page.id, { name: 'Freeform' })
    const store = createEditorStore(graph)
    store.select([board.id])

    const result = filterBoardScopedToolResult(store, {
      page: page.name,
      children: [
        { id: board.id, type: 'FRAME', children: [{ id: boardChild.id, type: 'TEXT' }] },
        { id: freeform.id, type: 'SECTION' }
      ]
    }) as { children: Array<{ id: string }> }

    expect(result.children.map(({ id }) => id)).toEqual([board.id])
  })

  test('rejects a freeform root lookup before the read tool runs', () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    const board = graph.createNode('FRAME', page.id, { name: 'Board' })
    const freeform = graph.createNode('SECTION', page.id, { name: 'Freeform' })
    const store = createEditorStore(graph)
    store.select([board.id])

    expect(() =>
      prepareBoardScopedToolArgs(
        store,
        { name: 'get_page_tree', mutates: false },
        {
          root_id: freeform.id
        }
      )
    ).toThrow('outside the active board')
  })

  test('guards camelCase node references at the tool boundary', () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    const board = graph.createNode('FRAME', page.id, { name: 'Board' })
    const freeform = graph.createNode('SECTION', page.id, { name: 'Freeform' })
    const store = createEditorStore(graph)
    store.select([board.id])

    expect(() =>
      prepareBoardScopedToolArgs(
        store,
        { name: 'set_fill', mutates: true },
        {
          nodeId: freeform.id
        }
      )
    ).toThrow('outside the active board')
  })

  test('filters a freeform result object and string node collections', () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    const board = graph.createNode('FRAME', page.id, { name: 'Board' })
    const freeform = graph.createNode('SECTION', page.id, { name: 'Freeform' })
    const store = createEditorStore(graph)
    store.select([board.id])

    expect(
      filterBoardScopedToolResult(store, { id: freeform.id, name: 'Freeform' })
    ).toBeUndefined()
    expect(filterBoardScopedToolResult(store, { ids: [board.id, freeform.id] })).toEqual({
      ids: [board.id]
    })
  })

  test('keeps components from any page readable and reusable', () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    const board = graph.createNode('FRAME', page.id, { name: 'Board' })
    const library = graph.addPage('Library')
    const button = graph.createNode('COMPONENT', library.id, { name: 'Button/Primary' })
    const label = graph.createNode('TEXT', button.id, { name: 'Label' })
    const store = createEditorStore(graph)
    store.select([board.id])

    expect(
      filterBoardScopedToolResult(store, {
        count: 1,
        components: [{ id: button.id, type: 'COMPONENT', children: [{ id: label.id }] }]
      })
    ).toEqual({
      count: 1,
      components: [{ id: button.id, type: 'COMPONENT', children: [{ id: label.id }] }]
    })
    expect(
      prepareBoardScopedToolArgs(
        store,
        { name: 'create_instance', mutates: true },
        { component_id: button.id }
      )
    ).toMatchObject({ parent_id: board.id })
  })

  test('opens every board when none is selected but still requires a target to create', () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    const first = graph.createNode('FRAME', page.id, { name: 'First' })
    const second = graph.createNode('FRAME', page.id, { name: 'Second' })
    const freeform = graph.createNode('SECTION', page.id, { name: 'Freeform' })
    const store = createEditorStore(graph)
    store.clearSelection()

    expect(
      filterBoardScopedToolResult(store, {
        children: [{ id: first.id }, { id: second.id }, { id: freeform.id }]
      })
    ).toEqual({ children: [{ id: first.id }, { id: second.id }] })
    expect(
      prepareBoardScopedToolArgs(store, { name: 'set_fill', mutates: true }, { id: second.id })
    ).toEqual({ id: second.id })
    expect(() =>
      prepareBoardScopedToolArgs(store, { name: 'render', mutates: true }, { jsx: '<Frame />' })
    ).toThrow('Select exactly one interface board')
    expect(
      prepareBoardScopedToolArgs(
        store,
        { name: 'render', mutates: true },
        { jsx: '<Frame />', parent_id: second.id }
      )
    ).toMatchObject({ parent_id: second.id })
  })

  test('lets an agent create pages and new screens on them', () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    const board = graph.createNode('FRAME', page.id, { name: 'Board' })
    const library = graph.addPage('Library')
    const store = createEditorStore(graph)
    store.select([board.id])

    expect(
      prepareBoardScopedToolArgs(
        store,
        { name: 'render', mutates: true },
        { jsx: '<Frame />', parent_id: page.id }
      )
    ).toMatchObject({ parent_id: page.id })
    expect(filterBoardScopedToolResult(store, { id: library.id, name: 'Library' })).toEqual({
      id: library.id,
      name: 'Library'
    })
  })

  test('keeps the screens an agent created within its reach', () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    const selected = graph.createNode('FRAME', page.id, { name: 'Selected' })
    const created = graph.createNode('FRAME', page.id, { name: 'Created' })
    const label = graph.createNode('TEXT', created.id, { name: 'Label' })
    const store = createEditorStore(graph)
    store.select([selected.id])
    const read = () =>
      prepareBoardScopedToolArgs(store, { name: 'get_node', mutates: false }, { id: label.id })

    expect(read).toThrow('outside the active board')
    rememberAgentBoard(store, created.id)
    expect(read()).toEqual({ id: label.id })
    expect([...store.state.selectedIds]).toEqual([selected.id])
  })
})
