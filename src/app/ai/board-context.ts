import { colorToHex } from '@open-pencil/core/color'

import type { EditorStore } from '@/app/editor/active-store'

import { describeAIScope, resolveAIScope } from './board-scope'

export function buildBoardAgentContext(store: EditorStore): string {
  const scope = resolveAIScope(store)
  const scopedNodes = [...scope.nodeIds]
    .map((id) => store.graph.getNode(id))
    .filter((node): node is NonNullable<typeof node> => node !== undefined)
  const components = scopedNodes
    .filter((node) => node.type === 'COMPONENT' || node.type === 'COMPONENT_SET')
    .map((node) => node.name.trim())
    .filter((name) => name.length > 0)
  const selected = [...store.state.selectedIds]
    .filter((id) => scope.nodeIds.has(id))
    .map((id) => store.graph.getNode(id))
    .filter((node): node is NonNullable<typeof node> => node !== undefined)
    .map((node) => `${node.name.trim() || node.id} (${node.type})`)

  const fonts = new Set<string>()
  const paintedColors = new Set<string>()
  for (const node of scopedNodes) {
    if (node.type === 'TEXT' && node.fontFamily.trim()) fonts.add(node.fontFamily.trim())
    for (const paint of node.fills) {
      if (paint.visible && paint.type === 'SOLID') paintedColors.add(colorToHex(paint.color))
    }
    for (const paint of node.strokes) {
      if (paint.visible) paintedColors.add(colorToHex(paint.color))
    }
  }

  const brandColors = [...store.graph.variables.values()]
    .filter((variable) => variable.type === 'COLOR')
    .flatMap((variable) => {
      const modeId = store.graph.getActiveModeId(variable.collectionId)
      const value = variable.valuesByMode[modeId]
      if (!value || typeof value !== 'object' || !('r' in value)) return []
      return [`${variable.name} = ${colorToHex(value)}`]
    })

  const lines = [
    describeAIScope(store),
    'Only nodes in the active interface board scope may be inspected or mutated.',
    'Page-level freeform content is intentionally excluded unless the user explicitly changes the scope.'
  ]
  if (components.length > 0) {
    lines.push(`Reusable components in scope: ${[...new Set(components)].slice(0, 100).join(', ')}`)
  }
  if (selected.length > 0) {
    lines.push(`Selected interface elements: ${selected.slice(0, 50).join(', ')}`)
  }
  if (fonts.size > 0) {
    lines.push(`Typography used by the board: ${[...fonts].slice(0, 30).join(', ')}`)
  }
  if (brandColors.length > 0) {
    lines.push(`Brand color variables: ${brandColors.slice(0, 50).join(', ')}`)
  }
  if (paintedColors.size > 0) {
    lines.push(`Rendered colors in the board: ${[...paintedColors].slice(0, 50).join(', ')}`)
  }

  return `\n\n## OpenPencil board context\n${lines.join('\n')}`
}
