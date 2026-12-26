import { describe, expect, test } from 'bun:test'

import { createEditor } from '@open-pencil/core/editor'

import { handleDrawMove, startShapeDraw } from '#vue/shared/input/draw'
import type { DragState } from '#vue/shared/input/types'

describe('board-aware drawing', () => {
  test('creates shapes inside the top-level frame under the pointer', () => {
    const editor = createEditor()
    const boardId = editor.createShape('FRAME', 100, 100, 320, 240, editor.state.currentPageId)
    editor.setTool('RECTANGLE')

    let drag: DragState | null = null
    startShapeDraw(140, 150, editor, (next) => {
      drag = next
    })

    expect(drag?.type).toBe('draw')
    if (!drag || drag.type !== 'draw') throw new Error('Expected a draw drag')
    const shape = editor.graph.getNode(drag.nodeId)
    expect(shape?.parentId).toBe(boardId)
    expect(shape?.x).toBe(40)
    expect(shape?.y).toBe(50)

    handleDrawMove(drag, 240, 250, false, editor)
    const resized = editor.graph.getNode(drag.nodeId)
    expect(resized?.width).toBe(100)
    expect(resized?.height).toBe(100)
  })

  test('keeps a new board at page level when drawn over another board', () => {
    const editor = createEditor()
    const existingBoard = editor.createShape(
      'FRAME',
      100,
      100,
      320,
      240,
      editor.state.currentPageId
    )
    editor.setTool('FRAME')

    let drag: DragState | null = null
    startShapeDraw(140, 150, editor, (next) => {
      drag = next
    })

    expect(drag?.type).toBe('draw')
    if (!drag || drag.type !== 'draw') throw new Error('Expected a draw drag')
    const board = editor.graph.getNode(drag.nodeId)
    expect(board?.type).toBe('FRAME')
    expect(board?.parentId).toBe(editor.state.currentPageId)
    expect(board?.parentId).not.toBe(existingBoard)
  })
})
