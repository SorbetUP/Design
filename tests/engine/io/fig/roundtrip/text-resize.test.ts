import { describe, expect, test } from 'bun:test'

import { renderJSX } from '@open-pencil/core/design-jsx'
import { exportFigFile, parseFigFile } from '@open-pencil/core/io/formats/fig'
import { SceneGraph } from '@open-pencil/scene-graph'

describe('text resize mode in a saved document', () => {
  test('keeps a label inside auto layout sized by its content', async () => {
    const graph = new SceneGraph()
    const frame = graph.createNode('FRAME', graph.getPages()[0].id, { layoutMode: 'VERTICAL' })
    graph.createNode('TEXT', frame.id, { text: 'Label', textAutoResize: 'WIDTH_AND_HEIGHT' })

    const reopened = await parseFigFile((await exportFigFile(graph)).buffer as ArrayBuffer)
    const label = [...reopened.getAllNodes()].find((node) => node.type === 'TEXT')

    expect(label?.textAutoResize).toBe('WIDTH_AND_HEIGHT')
  })

  test('keeps the size of a label an instance replaced', async () => {
    const graph = new SceneGraph()
    const [component] = await renderJSX(
      graph,
      `<Component name="Stat" w={268} h="hug" flex="col" properties={[{ id: 'label', name: 'Label', type: 'TEXT', defaultValue: 'Label' }]}>
        <Text propertyRefs={[{ propertyId: 'label', field: 'TEXT' }]} size={13}>Label</Text>
      </Component>`
    )
    await renderJSX(
      graph,
      `<Frame w={600} h={200} flex="col"><Instance of="${component.id}" properties={{ label: 'Distance from the Sun' }} /></Frame>`
    )
    const widthOf = (source: SceneGraph) =>
      [...source.getAllNodes()].find((node) => node.text === 'Distance from the Sun')?.width

    const reopened = await parseFigFile((await exportFigFile(graph)).buffer as ArrayBuffer)

    expect(widthOf(reopened)).toBeCloseTo(widthOf(graph) ?? 0, 2)
  })
})
