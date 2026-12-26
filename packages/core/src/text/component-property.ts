import { applyComponentPropertyValue, findComponentPropertyTargets } from '@open-pencil/scene-graph'
import type { ComponentPropertyDefinition, SceneGraph, SceneNode } from '@open-pencil/scene-graph'

import { estimateTextSize, getTextMeasurer } from '#core/layout/text-measurement'

/**
 * Assigns an instance property and resizes the labels it rewrote. Layout may keep a stored
 * size, so without this a longer text would wrap in the box of the component's default.
 */
export function assignInstanceProperty(
  graph: SceneGraph,
  instanceId: string,
  definition: ComponentPropertyDefinition,
  value: string
): SceneNode | null {
  const result = applyComponentPropertyValue(graph, instanceId, definition, value)
  const instance = graph.getNode(instanceId)
  if (!result || !instance || definition.type !== 'TEXT') return result
  for (const { node, field } of findComponentPropertyTargets(graph, instance, definition.id)) {
    const text = graph.getNode(node.id)
    if (field !== 'TEXT' || text?.textAutoResize !== 'WIDTH_AND_HEIGHT') continue
    const size = getTextMeasurer()?.(text) ?? estimateTextSize(text)
    graph.updateNode(text.id, { width: size.width, height: size.height, derivedLayout: null })
  }
  return result
}
