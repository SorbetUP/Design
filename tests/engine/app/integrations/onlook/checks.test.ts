import { describe, expect, test } from 'bun:test'

import { analyzeWorkspace } from '@/app/integrations/onlook/checks'

describe('Onlook workspace checks', () => {
  test('finds orphan nodes, duplicate components and empty text', () => {
    const issues = analyzeWorkspace({
      nodes: [
        { id: 'root', type: 'FRAME', name: 'Root', parentId: null },
        { id: 'a', type: 'COMPONENT', name: 'Button', parentId: 'root' },
        { id: 'b', type: 'COMPONENT', name: 'Button', parentId: 'root' },
        { id: 'text', type: 'TEXT', name: 'Label', parentId: 'missing', characters: ' ' }
      ],
      tokens: []
    })

    expect(issues.map((issue) => issue.id)).toEqual([
      'duplicate-component-b',
      'orphan-text',
      'empty-text-text'
    ])
  })

  test('finds duplicate and incomplete tokens', () => {
    const issues = analyzeWorkspace({
      nodes: [],
      tokens: [
        { name: 'color.primary', value: '#00a98f' },
        { name: 'color.primary', value: '#fff' },
        { name: '', value: '' }
      ]
    })

    expect(issues).toHaveLength(2)
    expect(issues[0]?.message).toContain('plusieurs fois')
    expect(issues[1]?.severity).toBe('error')
  })
})
