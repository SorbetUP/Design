import type { Editor } from '@open-pencil/core/editor'
import type { SceneNode } from '@open-pencil/scene-graph'

export function usePropScrub(editor: Editor) {
  const previousValues = new Map<string, Record<string, number | string>>()
  type FrameResizeSnapshot = NonNullable<ReturnType<Editor['captureFrameResize']>>
  const frameResizeSnapshots = new Map<string, FrameResizeSnapshot>()

  function storePreviousValues(nodes: SceneNode[], key: string) {
    for (const n of nodes) {
      let rec = previousValues.get(n.id)
      if (!rec) {
        rec = {}
        previousValues.set(n.id, rec)
      }
      if (!(key in rec)) {
        rec[key] = n[key as keyof SceneNode] as number | string
      }
    }
  }

  function updateProp(nodes: SceneNode[], key: string, value: number | string) {
    const node = nodes.length === 1 ? nodes[0] : undefined
    if (
      node?.type === 'FRAME' &&
      (key === 'width' || key === 'height') &&
      Number.isFinite(Number(value))
    ) {
      const original =
        frameResizeSnapshots.get(node.id) ?? editor.captureFrameResize(node.id) ?? undefined
      if (original) {
        frameResizeSnapshots.set(node.id, original)
        editor.resizeFrameToDimensions(
          node.id,
          {
            name: node.name,
            width: key === 'width' ? Number(value) : node.width,
            height: key === 'height' ? Number(value) : node.height
          },
          { original, recordUndo: false }
        )
        return
      }
    }

    if (nodes.length > 1) {
      storePreviousValues(nodes, key)
    }
    for (const n of nodes) {
      editor.updateNode(n.id, { [key]: value })
    }
  }

  function commitProp(
    nodes: SceneNode[],
    key: string,
    _value: number | string,
    previous: number | string
  ) {
    const node = nodes.length === 1 ? nodes[0] : undefined
    if (node?.type === 'FRAME' && (key === 'width' || key === 'height')) {
      const original = frameResizeSnapshots.get(node.id)
      if (original) {
        editor.commitFrameResize(node.id, original)
        frameResizeSnapshots.delete(node.id)
        return
      }
    }

    if (nodes.length > 1) {
      for (const n of nodes) {
        const prev = previousValues.get(n.id)?.[key] ?? previous
        editor.commitNodeUpdate(n.id, { [key]: prev } as Partial<SceneNode>, `Change ${key}`)
      }
      previousValues.clear()
    } else {
      const n = nodes[0]
      editor.commitNodeUpdate(n.id, { [key]: previous } as Partial<SceneNode>, `Change ${key}`)
    }
  }

  return { updateProp, commitProp }
}
