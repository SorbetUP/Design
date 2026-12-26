import { describe, expect, test } from 'bun:test'

import { SceneGraph } from '@open-pencil/scene-graph'

import { MAX_ALWAYS_VISIBLE_WIRES, visibleInteractionWires } from '@/app/editor/interactions/wires'

function setup(count: number) {
  const graph = new SceneGraph()
  const page = graph.getPages()[0]
  const boards = [0, 1].map(() => graph.createNode('FRAME', page.id))
  const wires = Array.from({ length: count }, (_, index) => ({
    sourceNodeId: graph.createNode('RECTANGLE', boards[index % 2].id).id
  }))
  return { graph, boards, wires }
}

describe('interaction connectors', () => {
  test('are all shown while there are few of them', () => {
    const { graph, wires } = setup(MAX_ALWAYS_VISIBLE_WIRES)

    expect(visibleInteractionWires(graph, wires, new Set())).toEqual(wires)
  })

  test('follow the selection once they would cover the design', () => {
    const { graph, boards, wires } = setup(MAX_ALWAYS_VISIBLE_WIRES + 2)

    expect(visibleInteractionWires(graph, wires, new Set())).toEqual([])
    expect(visibleInteractionWires(graph, wires, new Set([wires[3].sourceNodeId]))).toEqual([
      wires[3]
    ])
    expect(visibleInteractionWires(graph, wires, new Set([boards[0].id]))).toEqual(
      wires.filter((_, index) => index % 2 === 0)
    )
  })
})
