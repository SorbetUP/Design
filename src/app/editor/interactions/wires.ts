import type { SceneGraph } from '@open-pencil/scene-graph'

/** Above this many, connectors hide the design they are supposed to explain. */
export const MAX_ALWAYS_VISIBLE_WIRES = 12

function isSelectedOrInside(
  graph: SceneGraph,
  nodeId: string,
  selectedIds: ReadonlySet<string>
): boolean {
  for (let id: string | null = nodeId; id; id = graph.getNode(id)?.parentId ?? null) {
    if (selectedIds.has(id)) return true
  }
  return false
}

/** A busy prototype only shows the connectors that start within the selection. */
export function visibleInteractionWires<Wire extends { sourceNodeId: string }>(
  graph: SceneGraph,
  wires: Wire[],
  selectedIds: ReadonlySet<string>
): Wire[] {
  if (wires.length <= MAX_ALWAYS_VISIBLE_WIRES) return wires
  return wires.filter((wire) => isSelectedOrInside(graph, wire.sourceNodeId, selectedIds))
}
