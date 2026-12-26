import { describe, expect, test } from 'bun:test'

import { renderJSX } from '@open-pencil/core/design-jsx'
import { SceneGraph } from '@open-pencil/scene-graph'

describe('text assigned to an instance', () => {
  test('is sized for its own content, not the component default', async () => {
    const graph = new SceneGraph()
    const [component] = await renderJSX(
      graph,
      `<Component name="Stat" w={268} h="hug" flex="col" properties={[{ id: 'label', name: 'Label', type: 'TEXT', defaultValue: 'Label' }]}>
        <Text propertyRefs={[{ propertyId: 'label', field: 'TEXT' }]} size={13}>Label</Text>
      </Component>`
    )
    const [frame] = await renderJSX(
      graph,
      `<Frame w={600} h={200} flex="col"><Instance of="${component.id}" properties={{ label: 'Distance from the Sun' }} /></Frame>`
    )
    const [instance] = graph.getChildren(frame.id)
    const [label] = graph.getChildren(instance.id)
    const [original] = graph.getChildren(component.id)

    expect(label.width).toBeGreaterThan(original.width * 2)
  })
})
