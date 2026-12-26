import type { SceneNode } from '@open-pencil/scene-graph'
import {
  collectResizeDescendants,
  computeConstrainedResizeChanges,
  type ResizeSnapshot
} from '@open-pencil/scene-graph/resize'

import type { EditorContext } from '#core/editor/types'

export interface FramePresetDimensions {
  name: string
  width: number
  height: number
}

export type FrameResizePatch = Pick<
  SceneNode,
  'width' | 'height' | 'primaryAxisSizing' | 'counterAxisSizing' | 'layoutGrow' | 'layoutAlignSelf'
>

export interface FrameResizeSnapshot {
  root: FrameResizePatch
  descendants: Map<string, ResizeSnapshot>
}

type CreateShape = (
  type: 'FRAME',
  x: number,
  y: number,
  width: number,
  height: number,
  parentId: string | undefined,
  name: string
) => string

function fixedSizePatch(
  ctx: EditorContext,
  node: SceneNode,
  preset: FramePresetDimensions
): FrameResizePatch {
  const parent = node.parentId ? ctx.graph.getNode(node.parentId) : undefined
  const inheritsStretch =
    node.layoutPositioning !== 'ABSOLUTE' &&
    parent?.layoutMode !== 'NONE' &&
    (parent?.layoutMode === 'GRID' || parent?.counterAxisAlign === 'STRETCH')

  return {
    width: preset.width,
    height: preset.height,
    primaryAxisSizing: 'FIXED',
    counterAxisSizing: 'FIXED',
    layoutGrow: 0,
    layoutAlignSelf:
      node.layoutAlignSelf === 'STRETCH' || (node.layoutAlignSelf === 'AUTO' && inheritsStretch)
        ? 'MIN'
        : node.layoutAlignSelf
  }
}

export function createFramePresetActions(ctx: EditorContext, createShape: CreateShape) {
  function createFrameFromPreset(preset: FramePresetDimensions): string {
    const { width: viewportWidth, height: viewportHeight } = ctx.getViewportSize()
    const centerX = (viewportWidth / 2 - ctx.state.panX) / ctx.state.zoom
    const centerY = (viewportHeight / 2 - ctx.state.panY) / ctx.state.zoom
    const previousSelection = new Set(ctx.state.selectedIds)
    const id = ctx.undo.runBatch('Create frame', () => {
      const createdId = createShape(
        'FRAME',
        centerX - preset.width / 2,
        centerY - preset.height / 2,
        preset.width,
        preset.height,
        undefined,
        preset.name
      )
      const createdSelection = new Set([createdId])
      ctx.setSelectedIds(createdSelection)
      ctx.undo.push({
        label: 'Select created frame',
        forward: () => ctx.setSelectedIds(new Set(createdSelection)),
        inverse: () => ctx.setSelectedIds(new Set(previousSelection))
      })
      return createdId
    })

    ctx.setActiveTool('SELECT')
    ctx.requestRender()
    return id
  }

  function applyResize(
    id: string,
    root: Partial<SceneNode>,
    descendants: ReadonlyMap<string, Partial<SceneNode> | ResizeSnapshot>
  ) {
    ctx.graph.updateNode(id, root)
    for (const [childId, changes] of descendants) {
      ctx.graph.updateNode(childId, changes)
      if ('vectorNetwork' in changes) ctx.getRenderer()?.invalidateVectorPath(childId)
    }
    ctx.runLayoutForNode(id)
  }

  function applyLayoutAwareResize(
    id: string,
    previous: FrameResizePatch,
    next: FrameResizePatch,
    originals: ReadonlyMap<string, ResizeSnapshot>
  ) {
    ctx.graph.updateNode(id, next)
    const provisional = computeConstrainedResizeChanges(ctx.graph, id, previous, next, originals)
    for (const [childId, changes] of provisional) ctx.graph.updateNode(childId, changes)
    ctx.runLayoutForNode(id)

    const final = computeConstrainedResizeChanges(ctx.graph, id, previous, next, originals)
    applyResize(id, next, final)
  }

  function captureFrameResize(id: string): FrameResizeSnapshot | null {
    const node = ctx.graph.getNode(id)
    if (node?.type !== 'FRAME') return null

    return {
      root: {
        width: node.width,
        height: node.height,
        primaryAxisSizing: node.primaryAxisSizing,
        counterAxisSizing: node.counterAxisSizing,
        layoutGrow: node.layoutGrow,
        layoutAlignSelf: node.layoutAlignSelf
      },
      descendants: collectResizeDescendants(ctx.graph, id) ?? new Map()
    }
  }

  function pushResizeUndo(id: string, original: FrameResizeSnapshot) {
    const final = captureFrameResize(id)
    if (!final) return

    ctx.undo.push({
      label: 'Resize frame',
      forward: () => applyLayoutAwareResize(id, original.root, final.root, original.descendants),
      inverse: () => {
        applyLayoutAwareResize(id, final.root, original.root, final.descendants)
        // Constraint math rounds and clamps, so the captured snapshot restores exactly.
        applyResize(id, original.root, original.descendants)
      }
    })
  }

  function resizeFrameToDimensions(
    id: string,
    preset: FramePresetDimensions,
    options: { original?: FrameResizeSnapshot; recordUndo?: boolean } = {}
  ) {
    const node = ctx.graph.getNode(id)
    if (node?.type !== 'FRAME') return

    const original = options.original ?? captureFrameResize(id)
    if (!original) return
    const next = fixedSizePatch(ctx, node, preset)
    const previous = original.root
    if (
      previous.width === next.width &&
      previous.height === next.height &&
      previous.primaryAxisSizing === next.primaryAxisSizing &&
      previous.counterAxisSizing === next.counterAxisSizing &&
      previous.layoutGrow === next.layoutGrow &&
      previous.layoutAlignSelf === next.layoutAlignSelf
    ) {
      return
    }

    applyLayoutAwareResize(id, previous, next, original.descendants)
    if (options.recordUndo !== false) pushResizeUndo(id, original)
    ctx.requestRender()
  }

  function resizeFrameToPreset(id: string, preset: FramePresetDimensions) {
    resizeFrameToDimensions(id, preset)
  }

  function commitFrameResize(id: string, original: FrameResizeSnapshot) {
    const final = captureFrameResize(id)
    if (!final) return
    if (
      original.root.width === final.root.width &&
      original.root.height === final.root.height &&
      original.root.primaryAxisSizing === final.root.primaryAxisSizing &&
      original.root.counterAxisSizing === final.root.counterAxisSizing &&
      original.root.layoutGrow === final.root.layoutGrow &&
      original.root.layoutAlignSelf === final.root.layoutAlignSelf
    ) {
      return
    }
    pushResizeUndo(id, original)
  }

  return {
    createFrameFromPreset,
    resizeFrameToPreset,
    captureFrameResize,
    resizeFrameToDimensions,
    commitFrameResize
  }
}
