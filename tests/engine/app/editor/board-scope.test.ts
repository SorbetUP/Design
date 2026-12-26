import { describe, expect, test } from 'bun:test'

import { SceneGraph } from '@open-pencil/scene-graph'

import {
  collectBoardNodeIds,
  getBoardRoots,
  getPreviewFrames,
  resolveBoardId,
  resolveBoardScope
} from '@/app/editor/boards/scope'

describe('board scope', () => {
  function createGraph() {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    const board = graph.createNode('FRAME', page.id, { name: 'Board' })
    const nestedFrame = graph.createNode('FRAME', board.id, { name: 'Nested frame' })
    const boardText = graph.createNode('TEXT', nestedFrame.id, { name: 'Board text' })
    const freeform = graph.createNode('SECTION', page.id, { name: 'Freeform' })
    const freeformShape = graph.createNode('RECTANGLE', freeform.id, { name: 'Freeform shape' })
    return { graph, page, board, nestedFrame, boardText, freeform, freeformShape }
  }

  test('recognizes top-level frames as boards and nested nodes as board content', () => {
    const { graph, page, board, nestedFrame, boardText, freeform } = createGraph()

    expect(getBoardRoots(graph, page.id).map((node) => node.id)).toEqual([board.id])
    expect(resolveBoardId(graph, boardText.id, page.id)).toBe(board.id)
    expect(resolveBoardId(graph, nestedFrame.id, page.id)).toBe(board.id)
    expect(resolveBoardId(graph, freeform.id, page.id)).toBeNull()
    expect(getPreviewFrames(graph, page.id).map((node) => node.id)).toEqual([
      board.id,
      nestedFrame.id
    ])
    expect(collectBoardNodeIds(graph, board.id)).toEqual(
      new Set([board.id, nestedFrame.id, boardText.id])
    )
  })

  test('derives a multi-board scope from selection and excludes page-level freeform content', () => {
    const { graph, page, board, nestedFrame, boardText, freeform, freeformShape } = createGraph()
    const scope = resolveBoardScope(graph, {
      pageId: page.id,
      selectedIds: [boardText.id, freeform.id]
    })

    expect(scope.boardIds).toEqual(new Set([board.id]))
    expect(scope.nodeIds).toEqual(new Set([board.id, nestedFrame.id, boardText.id]))
    expect(scope.nodeIds.has(boardText.id)).toBe(true)
    expect(scope.freeformNodeIds).toEqual(new Set([freeform.id, freeformShape.id]))
  })

  test('does not fall back to the whole page when there is no board selection', () => {
    const { graph, page, board, freeform } = createGraph()
    const scope = resolveBoardScope(graph, { pageId: page.id, selectedIds: [] })

    expect(scope.boardIds.size).toBe(0)
    expect(scope.nodeIds.size).toBe(0)
    expect(scope.freeformNodeIds.has(freeform.id)).toBe(true)
    expect(scope.freeformNodeIds.has(board.id)).toBe(true)
  })
})
