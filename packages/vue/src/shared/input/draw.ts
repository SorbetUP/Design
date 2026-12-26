import { DEFAULT_TEXT_HEIGHT, DEFAULT_TEXT_WIDTH } from '@open-pencil/core/constants'
import type { Editor } from '@open-pencil/core/editor'

import { TOOL_TO_NODE } from '#vue/shared/input/types'
import type { DragDraw, DragState } from '#vue/shared/input/types'

type DrawParent = {
  id: string
  originX: number
  originY: number
}

function drawParentAtPoint(cx: number, cy: number, editor: Editor): DrawParent | null {
  const pageId = editor.state.currentPageId
  const pageChildren = editor.graph.getChildren(pageId)

  // Top-level frames are the current board primitive. Search in reverse so a
  // later board behaves like the visually topmost board when they overlap.
  for (const node of pageChildren.toReversed()) {
    if (node.type !== 'FRAME' || !node.visible) continue
    const absolute = editor.graph.getAbsolutePosition(node.id)
    if (
      cx >= absolute.x &&
      cy >= absolute.y &&
      cx <= absolute.x + node.width &&
      cy <= absolute.y + node.height
    ) {
      return { id: node.id, originX: absolute.x, originY: absolute.y }
    }
  }

  return null
}

function drawCoordinates(cx: number, cy: number, editor: Editor) {
  const parent = drawParentAtPoint(cx, cy, editor)
  return parent
    ? {
        parentId: parent.id,
        x: cx - parent.originX,
        y: cy - parent.originY,
        parentOriginX: parent.originX,
        parentOriginY: parent.originY
      }
    : { parentId: undefined, x: cx, y: cy, parentOriginX: 0, parentOriginY: 0 }
}

export function startTextDraw(
  cx: number,
  cy: number,
  editor: Editor,
  setDrag: (d: DragState) => void
) {
  const coordinates = drawCoordinates(cx, cy, editor)
  editor.undo.beginBatch('Create text')
  const nodeId = editor.createShape(
    'TEXT',
    coordinates.x,
    coordinates.y,
    0,
    0,
    coordinates.parentId
  )
  editor.graph.updateNode(nodeId, { text: '' })
  editor.select([nodeId])
  setDrag({
    type: 'draw',
    startX: coordinates.x,
    startY: coordinates.y,
    nodeId,
    parentOriginX: coordinates.parentOriginX,
    parentOriginY: coordinates.parentOriginY
  })
}

export function startShapeDraw(
  cx: number,
  cy: number,
  editor: Editor,
  setDrag: (d: DragState) => void
) {
  const nodeType = TOOL_TO_NODE[editor.state.activeTool]
  if (!nodeType) return

  // Frames are the interface-board primitive. They must stay page-level even
  // when the pointer starts inside another board; otherwise a board would
  // silently become part of the interface it is meant to contain.
  const coordinates =
    nodeType === 'FRAME'
      ? { parentId: undefined, x: cx, y: cy, parentOriginX: 0, parentOriginY: 0 }
      : drawCoordinates(cx, cy, editor)
  editor.undo.beginBatch('Create shape')
  const nodeId = editor.createShape(
    nodeType,
    coordinates.x,
    coordinates.y,
    0,
    0,
    coordinates.parentId
  )
  editor.select([nodeId])
  setDrag({
    type: 'draw',
    startX: coordinates.x,
    startY: coordinates.y,
    nodeId,
    parentOriginX: coordinates.parentOriginX,
    parentOriginY: coordinates.parentOriginY
  })
}

export function handleDrawMove(
  d: DragDraw,
  cx: number,
  cy: number,
  shiftKey: boolean,
  editor: Editor
) {
  const localCx = cx - (d.parentOriginX ?? 0)
  const localCy = cy - (d.parentOriginY ?? 0)
  let w = localCx - d.startX
  let h = localCy - d.startY

  if (shiftKey) {
    const size = Math.max(Math.abs(w), Math.abs(h))
    w = Math.sign(w) * size
    h = Math.sign(h) * size
  }

  editor.updateNode(d.nodeId, {
    x: w < 0 ? d.startX + w : d.startX,
    y: h < 0 ? d.startY + h : d.startY,
    width: Math.abs(w),
    height: Math.abs(h)
  })
}

export function handleDrawUp(d: DragDraw, editor: Editor) {
  const node = editor.graph.getNode(d.nodeId)
  if (node?.type === 'TEXT') {
    const isPointText = node.width < 2 && node.height < 2
    editor.updateNode(d.nodeId, {
      width: isPointText ? DEFAULT_TEXT_WIDTH : node.width,
      height: isPointText ? DEFAULT_TEXT_HEIGHT : node.height,
      textAutoResize: isPointText ? 'WIDTH_AND_HEIGHT' : 'NONE'
    })
  } else if (node && node.width < 2 && node.height < 2) {
    editor.updateNode(d.nodeId, { width: 100, height: 100 })
  }
  if (node?.type === 'SECTION') {
    editor.adoptNodesIntoSection(node.id)
  }
  editor.commitResize(d.nodeId, { x: d.startX, y: d.startY, width: 0, height: 0 })
  editor.undo.commitBatch()
  editor.setTool('SELECT')
  if (node?.type === 'TEXT') editor.startTextEditing(node.id)
}
