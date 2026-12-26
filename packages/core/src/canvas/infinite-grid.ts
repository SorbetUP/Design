import type { Canvas } from 'canvaskit-wasm'

import type { SkiaRenderer } from '#core/canvas/renderer'

const BASE_GRID_STEP = 32
const MIN_SCREEN_STEP = 12
const MAX_DOTS = 9000

/**
 * Paints a small, zoom-aware dot grid in screen space before the scene.
 * The scene remains the source of truth; this is only navigation chrome.
 */
export function drawInfiniteGrid(r: SkiaRenderer, canvas: Canvas): void {
  let worldStep = BASE_GRID_STEP
  let screenStep = worldStep * r.zoom
  while (screenStep < MIN_SCREEN_STEP) {
    worldStep *= 2
    screenStep = worldStep * r.zoom
  }

  const columns = Math.ceil(r.viewportWidth / screenStep) + 1
  const rows = Math.ceil(r.viewportHeight / screenStep) + 1
  const totalDots = columns * rows
  if (totalDots > MAX_DOTS) return

  const luminance = 0.2126 * r.pageColor.r + 0.7152 * r.pageColor.g + 0.0722 * r.pageColor.b
  const dotAlpha = luminance < 0.5 ? 0.16 : 0.12
  const dotColor = luminance < 0.5 ? 1 : 0
  r.auxFill.setColor(r.ck.Color4f(dotColor, dotColor, dotColor, dotAlpha))

  const offsetX = ((r.panX % screenStep) + screenStep) % screenStep
  const offsetY = ((r.panY % screenStep) + screenStep) % screenStep
  const radius = Math.min(1.5, Math.max(0.7, screenStep * 0.035))

  for (let column = 0; column < columns; column += 1) {
    const x = offsetX + column * screenStep
    for (let row = 0; row < rows; row += 1) {
      canvas.drawCircle(x, offsetY + row * screenStep, radius, r.auxFill)
    }
  }
}
