import type { SceneGraph } from '@open-pencil/scene-graph'

/** State shared by every node rendered into one prototype document. */
export interface RenderContext {
  graph: SceneGraph
  /** Nodes that start a declared interaction, so they must be clickable. */
  sources: ReadonlySet<string>
  /** Image fills already given a CSS class, so each picture is embedded once. */
  images: Map<string, string>
  /** Pictures of nodes HTML cannot express, keyed by node id. */
  rasters: ReadonlyMap<string, string>
}

export function createRenderContext(
  graph: SceneGraph,
  sources: ReadonlySet<string> = new Set(),
  rasters: ReadonlyMap<string, string> = new Map()
): RenderContext {
  return { graph, sources, rasters, images: new Map() }
}

export function escapeHTML(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}
