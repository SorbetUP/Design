import { describe, expect, test } from 'bun:test'

import { SceneGraph } from '@open-pencil/scene-graph'

import {
  containerDeclarations,
  isResponsiveScreen,
  placementDeclarations,
  responsiveScreenDeclarations
} from '@/app/code/prototype/layout'

function setup() {
  const graph = new SceneGraph()
  const page = graph.getPages()[0]
  const screen = graph.createNode('FRAME', page.id, { name: 'Screen', width: 1000, height: 600 })
  return { graph, screen }
}

describe('prototype responsive layout', () => {
  test('pins, stretches, centers, and scales children like canvas constraints', () => {
    const { graph, screen } = setup()
    const place = (props: Parameters<SceneGraph['createNode']>[2]) =>
      placementDeclarations(
        graph,
        graph.createNode('RECTANGLE', screen.id, { width: 100, height: 40, ...props })
      )

    expect(place({ x: 880, horizontalConstraint: 'MAX' })).toContain('right:20px')
    const stretched = place({ x: 20, width: 960, horizontalConstraint: 'STRETCH' })
    expect(stretched).toContain('left:20px')
    expect(stretched).toContain('right:20px')
    expect(stretched.join(';')).not.toContain('width:960px')
    expect(place({ x: 450, horizontalConstraint: 'CENTER' })).toContain('left:calc(50% + -50px)')
    expect(place({ x: 100, horizontalConstraint: 'SCALE' })).toContain('width:10%')
    expect(isResponsiveScreen(graph, screen)).toBe(true)
  })

  test('maps auto layout containers and their filling children to flexbox', () => {
    const { graph, screen } = setup()
    graph.updateNode(screen.id, {
      layoutMode: 'HORIZONTAL',
      itemSpacing: 16,
      paddingLeft: 24,
      counterAxisAlign: 'CENTER'
    })
    const fill = graph.createNode('FRAME', screen.id, { width: 100, height: 40, layoutGrow: 1 })
    const fixed = graph.createNode('RECTANGLE', screen.id, { width: 80, height: 40 })

    const container = containerDeclarations(graph.getNode(screen.id) ?? screen)
    expect(container).toContain('flex-direction:row')
    expect(container).toContain('gap:0px 16px')
    expect(container).toContain('padding:0px 0px 0px 24px')
    expect(placementDeclarations(graph, fill)).toContain('flex:1 1 0px')
    expect(placementDeclarations(graph, fill).join(';')).not.toContain('width:100px')
    expect(placementDeclarations(graph, fixed)).toContain('width:80px')
    expect(responsiveScreenDeclarations(graph, graph.getNode(screen.id) ?? screen)).toContain(
      'width:100%'
    )
  })

  test('keeps a screen without responsive intent at its designed size', () => {
    const { graph, screen } = setup()
    graph.createNode('RECTANGLE', screen.id, { width: 100, height: 40 })

    expect(isResponsiveScreen(graph, screen)).toBe(false)
  })
})
