import {
  restoreScreenModelReferences,
  type SceneNode,
  type ScreenModel
} from '@open-pencil/scene-graph'

import type { EditorContext } from '#core/editor/types'

import { restoreSubtree } from './subtree-history'

export type DeletedEntry = {
  id: string
  parentId: string
  index: number
  subtree: Map<string, SceneNode>
  screenModelSnapshot?: ScreenModel
}

export function recreateSnapshots(ctx: EditorContext, snapshots: SceneNode[], pageId: string) {
  for (const snapshot of snapshots) {
    ctx.graph.restoreNodeWithId(snapshot.id, snapshot.type, snapshot.parentId ?? pageId, {
      ...snapshot,
      childIds: []
    })
  }
}

export function deleteIds(ctx: EditorContext, ids: string[]) {
  for (const id of [...ids].reverse()) ctx.graph.deleteNode(id)
}

export function restoreDeletedEntries(ctx: EditorContext, entries: DeletedEntry[]) {
  for (const { id, parentId, index, subtree } of [...entries].reverse()) {
    const rootSnap = subtree.get(id)
    if (rootSnap) restoreSubtree(ctx.graph, rootSnap, parentId, subtree)
    if (index >= 0) ctx.graph.reorderChild(id, parentId, index)
  }
  const screenModelSnapshot = entries.find(
    (entry) => entry.screenModelSnapshot
  )?.screenModelSnapshot
  if (screenModelSnapshot) {
    const restoredNodeIds = new Set(entries.flatMap((entry) => [...entry.subtree.keys()]))
    ctx.graph.setScreenModel(
      restoreScreenModelReferences(
        ctx.graph.screenModel,
        screenModelSnapshot,
        restoredNodeIds,
        ctx.graph.screenModelReferenceTombstones,
        ctx.graph
      )
    )
  }
}
