import { describe, expect, test } from 'bun:test'

import { createToolDescriptors } from '#mcp/tool/manifest'
import { COMPACT_TOOLS, toolsOutsideCompactProfile } from '#mcp/tool/profile'

describe('compact agent tool profile', () => {
  const names = createToolDescriptors(true).map((tool) => tool.name)

  test('only names tools that exist', () => {
    expect(COMPACT_TOOLS.filter((name) => !names.includes(name))).toEqual([])
  })

  test('disables everything else', () => {
    const disabled = toolsOutsideCompactProfile(names)
    expect(names.filter((name) => !disabled.includes(name)).sort()).toEqual(
      [...COMPACT_TOOLS].sort()
    )
  })
})
