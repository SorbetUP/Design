import type { ConstraintType, SceneGraph, SceneNode } from '@open-pencil/scene-graph'

/**
 * Turns the editor's auto layout and constraints into CSS, so a screen reflows in the browser
 * the way it does when its frame is resized on the canvas.
 */

type Axis = 'width' | 'height'

const ALIGN = {
  MIN: 'flex-start',
  CENTER: 'center',
  MAX: 'flex-end',
  STRETCH: 'stretch',
  BASELINE: 'baseline'
} as const

const JUSTIFY = {
  MIN: 'flex-start',
  CENTER: 'center',
  MAX: 'flex-end',
  SPACE_BETWEEN: 'space-between'
} as const

function isInFlow(node: SceneNode, parent: SceneNode | undefined): boolean {
  return !!parent && parent.layoutMode !== 'NONE' && node.layoutPositioning !== 'ABSOLUTE'
}

function axisSizing(node: SceneNode, axis: Axis): SceneNode['primaryAxisSizing'] {
  if (node.type === 'TEXT') {
    if (node.textAutoResize === 'WIDTH_AND_HEIGHT') return 'HUG'
    return node.textAutoResize === 'HEIGHT' && axis === 'height' ? 'HUG' : 'FIXED'
  }
  if (node.layoutMode !== 'HORIZONTAL' && node.layoutMode !== 'VERTICAL') return 'FIXED'
  const primary = (node.layoutMode === 'HORIZONTAL') === (axis === 'width')
  return primary ? node.primaryAxisSizing : node.counterAxisSizing
}

function limits(node: SceneNode): string[] {
  return [
    ...(node.minWidth === null ? [] : [`min-width:${node.minWidth}px`]),
    ...(node.maxWidth === null ? [] : [`max-width:${node.maxWidth}px`]),
    ...(node.minHeight === null ? [] : [`min-height:${node.minHeight}px`]),
    ...(node.maxHeight === null ? [] : [`max-height:${node.maxHeight}px`])
  ]
}

function gridTracks(tracks: SceneNode['gridTemplateColumns']): string {
  return tracks
    .map((track) => {
      if (track.sizing === 'FR') return `${track.value}fr`
      return track.sizing === 'FIXED' ? `${track.value}px` : 'auto'
    })
    .join(' ')
}

/** How a container arranges its own children. */
export function containerDeclarations(node: SceneNode): string[] {
  if (node.layoutMode === 'NONE') return []
  const padding = `padding:${node.paddingTop}px ${node.paddingRight}px ${node.paddingBottom}px ${node.paddingLeft}px`
  if (node.layoutMode === 'GRID') {
    return [
      'display:grid',
      padding,
      ...(node.gridTemplateColumns.length > 0
        ? [`grid-template-columns:${gridTracks(node.gridTemplateColumns)}`]
        : []),
      ...(node.gridTemplateRows.length > 0
        ? [`grid-template-rows:${gridTracks(node.gridTemplateRows)}`]
        : []),
      `gap:${node.gridRowGap}px ${node.gridColumnGap}px`
    ]
  }
  const row = node.layoutMode === 'HORIZONTAL'
  const primaryGap = node.primaryAxisAlign === 'SPACE_BETWEEN' ? 0 : node.itemSpacing
  const [rowGap, columnGap] = row
    ? [node.counterAxisSpacing, primaryGap]
    : [primaryGap, node.counterAxisSpacing]
  return [
    'display:flex',
    `flex-direction:${row ? 'row' : 'column'}`,
    `flex-wrap:${node.layoutWrap === 'WRAP' ? 'wrap' : 'nowrap'}`,
    `justify-content:${JUSTIFY[node.primaryAxisAlign]}`,
    `align-items:${ALIGN[node.counterAxisAlign]}`,
    ...(node.layoutWrap === 'WRAP' && node.counterAxisAlignContent === 'SPACE_BETWEEN'
      ? ['align-content:space-between']
      : []),
    `gap:${rowGap}px ${columnGap}px`,
    padding
  ]
}

function flowDeclarations(node: SceneNode, parent: SceneNode): string[] {
  const declarations = ['position:relative', 'flex-shrink:0']
  if (parent.layoutMode === 'GRID') {
    const cell = node.gridPosition
    if (cell) {
      declarations.push(
        `grid-column:${cell.column + 1} / span ${cell.columnSpan}`,
        `grid-row:${cell.row + 1} / span ${cell.rowSpan}`
      )
    }
  }
  const mainAxis: Axis = parent.layoutMode === 'VERTICAL' ? 'height' : 'width'
  for (const axis of ['width', 'height'] as const) {
    const sizing = axisSizing(node, axis)
    const main = axis === mainAxis && parent.layoutMode !== 'GRID'
    if (main && (node.layoutGrow > 0 || sizing === 'FILL')) {
      declarations.push(`flex:${node.layoutGrow || 1} 1 0px`, `min-${axis}:0`)
      continue
    }
    const stretched =
      !main &&
      (sizing === 'FILL' ||
        node.layoutAlignSelf === 'STRETCH' ||
        (node.layoutAlignSelf === 'AUTO' && parent.counterAxisAlign === 'STRETCH'))
    if (stretched) declarations.push('align-self:stretch')
    else if (sizing !== 'HUG') declarations.push(`${axis}:${node[axis]}px`)
  }
  if (node.layoutAlignSelf !== 'AUTO') {
    declarations.push(`align-self:${ALIGN[node.layoutAlignSelf]}`)
  }
  return declarations
}

function constraintDeclarations(
  constraint: ConstraintType,
  [start, end, size]: readonly [string, string, Axis],
  offset: number,
  length: number,
  parentLength: number,
  hugs: boolean
): string[] {
  const sized = hugs ? [] : [`${size}:${length}px`]
  if (constraint === 'MAX') return [`${end}:${parentLength - offset - length}px`, ...sized]
  if (constraint === 'STRETCH') {
    return [`${start}:${offset}px`, `${end}:${parentLength - offset - length}px`]
  }
  if (constraint === 'CENTER') {
    return [`${start}:calc(50% + ${offset - parentLength / 2}px)`, ...sized]
  }
  if (constraint === 'SCALE' && parentLength > 0) {
    return [
      `${start}:${(offset / parentLength) * 100}%`,
      `${size}:${(length / parentLength) * 100}%`
    ]
  }
  return [`${start}:${offset}px`, ...sized]
}

/** Position and size of a node inside its parent. */
export function placementDeclarations(graph: SceneGraph, node: SceneNode): string[] {
  const parent = node.parentId ? graph.getNode(node.parentId) : undefined
  let declarations: string[]
  if (parent && isInFlow(node, parent)) {
    declarations = flowDeclarations(node, parent)
  } else {
    const horizontal = constraintDeclarations(
      node.horizontalConstraint,
      ['left', 'right', 'width'],
      node.x,
      Math.max(0, node.width),
      parent?.width ?? node.width,
      axisSizing(node, 'width') === 'HUG'
    )
    const vertical = constraintDeclarations(
      node.verticalConstraint,
      ['top', 'bottom', 'height'],
      node.y,
      Math.max(0, node.height),
      parent?.height ?? node.height,
      axisSizing(node, 'height') === 'HUG'
    )
    declarations = ['position:absolute', ...horizontal, ...vertical]
  }
  const transforms = [
    ...(node.rotation ? [`rotate(${node.rotation}deg)`] : []),
    ...(node.flipX || node.flipY ? [`scale(${node.flipX ? -1 : 1},${node.flipY ? -1 : 1})`] : [])
  ]
  if (transforms.length > 0) declarations.push(`transform:${transforms.join(' ')}`)
  return [...declarations, ...limits(node)]
}

/** A screen adapts to the window when its design says how: auto layout or constraints. */
export function isResponsiveScreen(graph: SceneGraph, screen: SceneNode): boolean {
  if (screen.layoutMode !== 'NONE') return true
  return graph.getChildren(screen.id).some((child) => child.horizontalConstraint !== 'MIN')
}

/** Size of a screen that follows the window, tall enough to keep the designed content. */
export function responsiveScreenDeclarations(graph: SceneGraph, screen: SceneNode): string[] {
  const contentBottom =
    screen.layoutMode === 'NONE'
      ? Math.max(
          0,
          ...graph
            .getChildren(screen.id)
            .filter((child) => child.visible && child.verticalConstraint === 'MIN')
            .map((child) => child.y + child.height)
        )
      : 0
  return [
    'width:100%',
    `min-height:max(100vh, ${contentBottom}px)`,
    ...(screen.layoutMode === 'NONE' ? [`height:max(100vh, ${contentBottom}px)`] : []),
    ...limits(screen)
  ]
}
