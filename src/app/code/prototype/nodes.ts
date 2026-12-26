import { colorToCSS } from '@open-pencil/core/color'
import { transformTextCase } from '@open-pencil/core/text'
import type { CharacterStyleOverride, SceneNode } from '@open-pencil/scene-graph'

import { escapeHTML, type RenderContext } from './context'
import { containerDeclarations, placementDeclarations } from './layout'
import { paintNode, solidColor } from './paint'

type InteractiveKind = 'button' | 'link' | 'input' | 'select' | 'toggle'

function interactiveKind(node: SceneNode): InteractiveKind | null {
  const name = node.name.trim().toLowerCase()
  if (/^(toggle|switch)(\b|[-_\s])/.test(name)) return 'toggle'
  if (/^(button|btn|cta|tab)(\b|[-_\s])/.test(name)) return 'button'
  if (/^(link|anchor)(\b|[-_\s])/.test(name)) return 'link'
  if (/^(input|field|search)(\b|[-_\s])/.test(name)) return 'input'
  if (/^(select|dropdown)(\b|[-_\s])/.test(name)) return 'select'
  return null
}

function interactiveLabel(name: string): string {
  const label = name
    .replace(/\s+(?:->|→|to)\s+(.+)$/i, '')
    .replace(
      /^(?:toggle|switch|button|btn|cta|tab|link|anchor|input|field|search|select|dropdown)\b[-_:\s]*/i,
      ''
    )
    .trim()
  return label || 'Action'
}

function selectOptions(name: string): string[] {
  const match = name.match(/(?:options?|choices?)\s*[:=]\s*(.+)$/i)
  return match
    ? match[1]
        .split('|')
        .map((option) => option.trim())
        .filter(Boolean)
    : []
}

const VERTICAL_ALIGN = { TOP: '', CENTER: 'center', BOTTOM: 'flex-end' } as const

function fontDeclarations(node: SceneNode): string[] {
  const color = solidColor(node)
  return [
    ...(color ? [`color:${color}`] : []),
    `font-family:${JSON.stringify(node.fontFamily)},system-ui,sans-serif`,
    `font-size:${node.fontSize}px`,
    `font-weight:${node.fontWeight}`,
    ...(node.italic ? ['font-style:italic'] : []),
    `text-align:${node.textAlignHorizontal === 'JUSTIFIED' ? 'justify' : node.textAlignHorizontal.toLowerCase()}`,
    `line-height:${node.lineHeight === null ? 'normal' : `${node.lineHeight}px`}`,
    `letter-spacing:${node.letterSpacing}px`
  ]
}

function runDeclarations(style: CharacterStyleOverride): string {
  const fill = style.fills?.find((candidate) => candidate.visible && candidate.type === 'SOLID')
  return [
    ...(fill ? [`color:${colorToCSS({ ...fill.color, a: fill.opacity })}`] : []),
    ...(style.fontFamily ? [`font-family:${JSON.stringify(style.fontFamily)}`] : []),
    ...(style.fontSize ? [`font-size:${style.fontSize}px`] : []),
    ...(style.fontWeight ? [`font-weight:${style.fontWeight}`] : []),
    ...(style.italic ? ['font-style:italic'] : []),
    ...(style.textDecoration === 'UNDERLINE' ? ['text-decoration:underline'] : []),
    ...(style.textDecoration === 'STRIKETHROUGH' ? ['text-decoration:line-through'] : [])
  ].join(';')
}

function textContent(node: SceneNode): string {
  const cased = (value: string) => escapeHTML(transformTextCase(value, node.textCase))
  if (node.styleRuns.length === 0) return cased(node.text)
  let position = 0
  return node.styleRuns
    .map((run) => {
      const text = node.text.slice(position, position + run.length)
      position += run.length
      return `<span style="${escapeHTML(runDeclarations(run.style))}">${cased(text)}</span>`
    })
    .join('')
}

function textParts(node: SceneNode): { declarations: string[]; content: string } {
  const align = VERTICAL_ALIGN[node.textAlignVertical]
  const declarations = [
    ...fontDeclarations(node),
    // Auto-sized text must not wrap because a browser measures glyphs slightly differently.
    `white-space:${node.textAutoResize === 'WIDTH_AND_HEIGHT' ? 'pre' : 'pre-wrap'}`,
    ...(node.textDecoration === 'UNDERLINE' ? ['text-decoration:underline'] : []),
    ...(node.textDecoration === 'STRIKETHROUGH' ? ['text-decoration:line-through'] : []),
    ...(align ? ['display:flex', 'flex-direction:column', `justify-content:${align}`] : [])
  ]
  const content = textContent(node)
  return { declarations, content: align ? `<span>${content}</span>` : content }
}

function tagForNode(node: SceneNode, kind: InteractiveKind | null): string {
  if (kind === 'button' || kind === 'toggle') return 'button'
  if (kind === 'link') return 'a'
  if (kind === 'select') return 'select'
  return node.type === 'TEXT' ? 'span' : 'div'
}

function attributesForInteractiveKind(kind: InteractiveKind | null): string {
  if (kind === 'button') return ' type="button"'
  if (kind === 'toggle') return ' type="button" aria-pressed="false"'
  if (kind === 'link') return ' href="#"'
  return ''
}

function visibleChildren(context: RenderContext, node: SceneNode): SceneNode[] {
  return context.graph.getChildren(node.id).filter((child) => child.visible)
}

export function childrenHTML(context: RenderContext, parent: SceneNode): string {
  return visibleChildren(context, parent)
    .map((child) => nodeToHTML(context, child))
    .join('')
}

/**
 * A typable field: the designed box and icons stay, and the designed text becomes the
 * placeholder of a real input placed where that text was.
 */
function inputHTML(context: RenderContext, node: SceneNode, attrs: string): string {
  const label = interactiveLabel(node.name)
  const children = visibleChildren(context, node)
  const text = children.find((child) => child.type === 'TEXT')
  const paint = paintNode(context, node)
  const declarations = text
    ? [...fontDeclarations(text), `left:${text.x}px`]
    : ['left:0', 'padding:0 12px']
  const style = escapeHTML(
    ['position:absolute', 'top:0', 'right:0', 'height:100%', ...declarations].join(';')
  )
  const field = `<input class="op-field" type="text" data-open-pencil-interactive="input" data-open-pencil-node="${escapeHTML(node.id)}:field" aria-label="${escapeHTML(label)}" placeholder="${escapeHTML(text ? text.text : label)}" style="${style}" />`
  const others = children
    .filter((child) => child !== text)
    .map((child) => nodeToHTML(context, child))
    .join('')
  return `<div${attrs}>${paint.layer}${others}${field}</div>`
}

function rasterHTML(context: RenderContext, node: SceneNode, source: string): string {
  // The picture already includes the node's rotation, flip, and opacity.
  const style = placementDeclarations(context.graph, {
    ...node,
    rotation: 0,
    flipX: false,
    flipY: false
  })
  return `<img data-open-pencil-node="${escapeHTML(node.id)}" src="${source}" alt="" style="${escapeHTML([...style, 'display:block'].join(';'))}" />`
}

function selectHTML(node: SceneNode, attrs: string): string {
  const options = selectOptions(node.name)
  const optionHTML = options.length
    ? options
        .map((option) => `<option value="${escapeHTML(option)}">${escapeHTML(option)}</option>`)
        .join('')
    : `<option value="">${escapeHTML(interactiveLabel(node.name))}</option>`
  return `<select${attrs}>${optionHTML}</select>`
}

function boxDeclarations(node: SceneNode, kind: InteractiveKind | null): string[] {
  const blended = node.blendMode !== 'NORMAL' && node.blendMode !== 'PASS_THROUGH'
  return [
    ...(node.opacity < 1 ? [`opacity:${node.opacity}`] : []),
    ...(node.clipsContent ? ['overflow:hidden'] : []),
    ...(blended ? [`mix-blend-mode:${node.blendMode.toLowerCase().replaceAll('_', '-')}`] : []),
    ...(kind ? ['cursor:pointer', 'user-select:none'] : [])
  ]
}

function nodeAttributes(
  node: SceneNode,
  kind: InteractiveKind | null,
  declarations: string[],
  paintClass = ''
): string {
  const control = kind && kind !== 'input' ? kind : null
  const classes = [control ? 'op-interactive' : '', paintClass].filter(Boolean).join(' ')
  return [
    ` data-open-pencil-node="${escapeHTML(node.id)}"`,
    node.type === 'INSTANCE' ? ' data-open-pencil-instance="true"' : '',
    classes ? ` class="${classes}"` : '',
    control
      ? ` data-open-pencil-interactive="${control}" aria-label="${escapeHTML(interactiveLabel(node.name))}"`
      : '',
    attributesForInteractiveKind(kind),
    ` style="${escapeHTML(declarations.join(';'))}"`
  ].join('')
}

export function nodeToHTML(context: RenderContext, node: SceneNode): string {
  const raster = context.rasters.get(node.id)
  if (raster) return rasterHTML(context, node, raster)

  const kind = interactiveKind(node) ?? (context.sources.has(node.id) ? 'button' : null)
  const text = node.type === 'TEXT' ? textParts(node) : null
  // A text fill is its glyph color, and its strokes would outline the box instead of the glyphs.
  const paint = text ? null : paintNode(context, node)
  const declarations = [
    ...placementDeclarations(context.graph, node),
    ...containerDeclarations(node),
    ...(paint?.declarations ?? text?.declarations ?? []),
    ...boxDeclarations(node, kind)
  ]
  const attrs = nodeAttributes(node, kind, declarations, paint?.className)

  if (kind === 'input') return inputHTML(context, node, attrs)
  if (kind === 'select') return selectHTML(node, attrs)
  const tag = tagForNode(node, kind)
  const content = text ? text.content : `${paint?.layer ?? ''}${childrenHTML(context, node)}`
  return `<${tag}${attrs}>${content}</${tag}>`
}
