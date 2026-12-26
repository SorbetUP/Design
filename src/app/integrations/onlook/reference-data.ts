import { encodeBase64 } from '@open-pencil/core/bytes'

const MAX_INLINE_IMAGE_BYTES = 1_500_000

/** Keeps small local image references available to the design model offline. */
export async function inlineImageReference(file: File): Promise<string | undefined> {
  if (!file.type.startsWith('image/') || file.size > MAX_INLINE_IMAGE_BYTES) return undefined
  const bytes = new Uint8Array(await file.arrayBuffer())
  return `data:${file.type};base64,${encodeBase64(bytes)}`
}
