import { parseFigBuffer } from '@open-pencil/fig'
import type { SceneGraph } from '@open-pencil/scene-graph'

import { type FigImportOptions, importNodeChanges } from '#core/kiwi/fig/import'
import { parseFigMetadata } from '#core/kiwi/fig/metadata'

/** Decode a FIG container into a graph, including the OpenPencil document metadata. */
export function parseFigGraph(
  buffer: ArrayBuffer,
  options: FigImportOptions | undefined,
  onPages: NonNullable<Parameters<typeof parseFigBuffer>[1]>
): SceneGraph {
  const { nodeChanges, blobs, images, figKiwiVersion, figSchemaDeflated, metaJSON } =
    parseFigBuffer(buffer, onPages)
  const graph = importNodeChanges(nodeChanges, blobs, new Map(images), options)
  graph.figKiwiVersion = figKiwiVersion
  graph.figSchemaDeflated = figSchemaDeflated
  const metadata = parseFigMetadata(metaJSON, graph)
  graph.figMetadata = metadata.metadata
  graph.setScreenModel(metadata.screenModel)
  graph.figMetadataHasOpaqueScreenModel = metadata.hasOpaqueScreenModel
  if (metadata.diagnostics.length > 0) {
    console.warn('OpenPencil FIG metadata was ignored:', metadata.diagnostics)
  }
  return graph
}
