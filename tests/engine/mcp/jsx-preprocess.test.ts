import { describe, expect, test } from 'bun:test'

import { renderTreeNode } from '@open-pencil/core/design-jsx'
import { SceneGraph } from '@open-pencil/scene-graph'

import { preprocessRPC } from '#mcp/jsx-preprocess'

describe('MCP render preprocessing', () => {
  test('keeps design variables bound once the tree has crossed the bridge', async () => {
    const graph = new SceneGraph()
    const collection = graph.createCollection('Theme')
    const color = { r: 1, g: 0, b: 0, a: 1 }
    const variable = graph.createVariable('brand', 'COLOR', collection.id, color)

    const body = preprocessRPC({
      command: 'tool',
      args: { name: 'render', args: { jsx: `<Frame bg={designVar('brand')} />` } }
    })
    // eslint-disable-next-line unicorn/prefer-structured-clone -- the bridge serializes to JSON
    const { tree } = JSON.parse(JSON.stringify(body)).args.args
    const result = await renderTreeNode(graph, tree)
    const node = graph.getNode(result.id)

    expect(node?.fills[0]?.color).toEqual(color)
    expect(node?.boundVariables['fills/0/color']).toBe(variable.id)
  })
})
