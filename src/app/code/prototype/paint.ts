import { colorToCSS } from '@open-pencil/core/color'
import { renderNodeShapeSVG } from '@open-pencil/core/io/formats/svg'
import type { Fill, SceneNode } from '@open-pencil/scene-graph'

import { dataURL, imageMime } from './assets'
import type { RenderContext } from './context'

/** How a node's own paint is reproduced: CSS where it is exact, inline SVG everywhere else. */
export interface NodePaint {
  declarations: string[]
  className?: string
  layer: string
}

const SHAPE_TYPES = new Set(['VECTOR', 'BOOLEAN_OPERATION', 'ELLIPSE', 'POLYGON', 'STAR', 'LINE'])

function visibleFills(node: SceneNode): Fill[] {
  return node.fills.filter((fill) => fill.visible)
}

export function solidColor(node: SceneNode): string | undefined {
  const fill = visibleFills(node).at(0)
  if (!fill) return undefined
  if (fill.type === 'SOLID') return colorToCSS({ ...fill.color, a: fill.opacity })
  const stop = fill.gradientStops?.at(0)
  return stop ? colorToCSS(stop.color) : undefined
}

function needsShape(node: SceneNode): boolean {
  if (SHAPE_TYPES.has(node.type)) return true
  if (node.strokes.some((stroke) => stroke.visible && stroke.dashPattern?.length)) return true
  const fills = visibleFills(node)
  return fills.length > 1 || fills.some((fill) => fill.type.startsWith('GRADIENT'))
}

function radiusDeclaration(node: SceneNode): string | undefined {
  if (node.type === 'ELLIPSE') return 'border-radius:50%'
  if (node.independentCorners) {
    return `border-radius:${node.topLeftRadius}px ${node.topRightRadius}px ${node.bottomRightRadius}px ${node.bottomLeftRadius}px`
  }
  return node.cornerRadius > 0 ? `border-radius:${node.cornerRadius}px` : undefined
}

/** Strokes are drawn as shadows so that they never shift absolutely positioned children. */
function strokeShadows(node: SceneNode): string[] {
  return node.strokes
    .filter((stroke) => stroke.visible)
    .map((stroke) => {
      const color = colorToCSS({ ...stroke.color, a: stroke.opacity })
      const inset = stroke.align === 'OUTSIDE' ? '' : 'inset '
      return `${inset}0 0 0 ${stroke.weight}px ${color}`
    })
}

function effectDeclarations(node: SceneNode, shaped: boolean, boxShadows: string[]): string[] {
  const filters: string[] = []
  const backdrop: string[] = []
  for (const effect of node.effects) {
    if (!effect.visible) continue
    const { x, y } = effect.offset
    if (effect.type === 'DROP_SHADOW' && shaped) {
      filters.push(`drop-shadow(${x}px ${y}px ${effect.radius / 2}px ${colorToCSS(effect.color)})`)
    } else if (effect.type === 'DROP_SHADOW' || effect.type === 'INNER_SHADOW') {
      const inset = effect.type === 'INNER_SHADOW' ? 'inset ' : ''
      boxShadows.push(
        `${inset}${x}px ${y}px ${effect.radius}px ${effect.spread}px ${colorToCSS(effect.color)}`
      )
    } else if (effect.type === 'BACKGROUND_BLUR') {
      backdrop.push(`blur(${effect.radius / 2}px)`)
    } else {
      filters.push(`blur(${effect.radius / 2}px)`)
    }
  }
  return [
    ...(boxShadows.length > 0 ? [`box-shadow:${boxShadows.join(',')}`] : []),
    ...(filters.length > 0 ? [`filter:${filters.join(' ')}`] : []),
    ...(backdrop.length > 0
      ? [`backdrop-filter:${backdrop.join(' ')}`, `-webkit-backdrop-filter:${backdrop.join(' ')}`]
      : [])
  ]
}

function imageClass(context: RenderContext, hash: string): string | undefined {
  const known = context.images.get(hash)
  if (known) return known
  if (!context.graph.images.has(hash)) return undefined
  const name = `op-img-${context.images.size}`
  context.images.set(hash, name)
  return name
}

export function imageRules(context: RenderContext): string {
  return [...context.images]
    .map(([hash, name]) => {
      const data = context.graph.images.get(hash)
      return data ? `.${name}{background-image:url(${dataURL(data, imageMime(data))})}` : ''
    })
    .join('')
}

export function paintNode(context: RenderContext, node: SceneNode): NodePaint {
  const shaped = needsShape(node)
  const declarations: string[] = []
  let className: string | undefined
  let layer = ''

  const radius = radiusDeclaration(node)
  if (radius) declarations.push(radius)

  if (shaped) {
    const prefix = `p${node.id.replace(/[^a-z0-9]/gi, '-')}-`
    layer = renderNodeShapeSVG(context.graph, node.id, prefix) ?? ''
  } else {
    const fill = visibleFills(node).at(0)
    if (fill?.type === 'IMAGE' && fill.imageHash) {
      className = imageClass(context, fill.imageHash)
      const size = fill.imageScaleMode === 'FIT' ? 'contain' : 'cover'
      if (fill.imageScaleMode === 'TILE') declarations.push('background-repeat:repeat')
      else
        declarations.push(
          `background-size:${size}`,
          'background-position:center',
          'background-repeat:no-repeat'
        )
      if (fill.opacity < 1) declarations.push(`opacity:${fill.opacity * node.opacity}`)
    } else if (fill?.type === 'SOLID') {
      declarations.push(`background:${colorToCSS({ ...fill.color, a: fill.opacity })}`)
    }
  }

  declarations.push(...effectDeclarations(node, shaped, shaped ? [] : strokeShadows(node)))
  return { declarations, className, layer }
}
