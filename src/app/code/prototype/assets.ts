import { encodeBase64 } from '@open-pencil/core/bytes'
import { fontManager, styleToWeight } from '@open-pencil/core/text'
import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'

import type { EditorStore } from '@/app/editor/active-store'
import { ensureGraphFonts } from '@/app/editor/fonts'

/** The prototype regenerates on every edit, so each binary is encoded once. */
const encoded = new WeakMap<ArrayBufferLike | Uint8Array, string>()

export function dataURL(data: Uint8Array | ArrayBuffer, mime: string): string {
  let base64 = encoded.get(data)
  if (base64 === undefined) {
    base64 = encodeBase64(data instanceof Uint8Array ? data : new Uint8Array(data))
    encoded.set(data, base64)
  }
  return `data:${mime};base64,${base64}`
}

export function imageMime(data: Uint8Array): string {
  if (data[0] === 0xff && data[1] === 0xd8) return 'image/jpeg'
  if (data[0] === 0x52 && data[1] === 0x49) return 'image/webp'
  if (data[0] === 0x47 && data[1] === 0x49) return 'image/gif'
  return 'image/png'
}

/**
 * The prototype runs in a sandbox that cannot see the editor's fonts, and on other devices they
 * may not be installed: embed the ones the screens use.
 */
export async function fontFaceRules(store: EditorStore, frameIds: string[]): Promise<string> {
  if (frameIds.length === 0) return ''
  try {
    await ensureGraphFonts(store.graph, frameIds, store.renderer)
  } catch (error) {
    console.warn('Prototype fonts could not be loaded; using the system family.', error)
  }
  return fontManager
    .collectFontKeys(store.graph, frameIds)
    .map(([family, style]) => {
      const data = fontManager.loadedData(family, style)
      if (!data) return ''
      const slant = /italic/i.test(style) ? 'italic' : 'normal'
      return `@font-face{font-family:${JSON.stringify(family)};font-weight:${styleToWeight(style)};font-style:${slant};src:url(${dataURL(data, 'font/ttf')})}`
    })
    .join('')
}

/** Masks and booleans without computed geometry have no HTML equivalent. */
function needsRaster(graph: SceneGraph, node: SceneNode): boolean {
  if (node.type === 'BOOLEAN_OPERATION') return node.fillGeometry.length === 0
  return node.childIds.some((id) => graph.getNode(id)?.isMask)
}

export async function rasterizeUnsupported(
  store: EditorStore,
  roots: Array<{ pageId: string; rootId: string }>
): Promise<Map<string, string>> {
  const rasters = new Map<string, string>()
  for (const { pageId, rootId } of roots) {
    const pending = [...(store.graph.getNode(rootId)?.childIds ?? [])]
    for (const id of pending) {
      const node = store.graph.getNode(id)
      if (!node?.visible) continue
      if (!needsRaster(store.graph, node)) {
        pending.push(...node.childIds)
        continue
      }
      try {
        const data = await store.renderExportImage([id], 2, 'PNG', pageId)
        if (data) rasters.set(id, dataURL(data, 'image/png'))
      } catch (error) {
        console.warn(`Could not rasterize node ${id} for the prototype.`, error)
      }
    }
  }
  return rasters
}
