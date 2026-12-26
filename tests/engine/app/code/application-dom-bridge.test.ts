import { describe, expect, test } from 'bun:test'

import {
  APPLICATION_DOM_BRIDGE_PROTOCOL,
  APPLICATION_DOM_BRIDGE_VERSION,
  generateApplicationDOMBridgeSnippet,
  parseApplicationDOMBridgeMessage,
  validateApplicationDOMBridgeBindings
} from '@/app/code/application-dom-bridge'

describe('application DOM bridge contract', () => {
  const expectation = { nonce: 'session-nonce', generation: 7 }

  test('accepts exact ready, selection, and bounded diagnostic payloads for the current session', () => {
    const base = {
      protocol: APPLICATION_DOM_BRIDGE_PROTOCOL,
      version: APPLICATION_DOM_BRIDGE_VERSION,
      nonce: expectation.nonce,
      generation: expectation.generation
    }

    expect(parseApplicationDOMBridgeMessage({ ...base, type: 'ready' }, expectation)?.type).toBe(
      'ready'
    )
    expect(
      parseApplicationDOMBridgeMessage(
        { ...base, type: 'select', designNodeId: 'node-1' },
        expectation
      )?.type
    ).toBe('select')
    expect(
      parseApplicationDOMBridgeMessage(
        {
          ...base,
          type: 'diagnostic',
          designNodeId: 'node-1',
          code: 'ambiguous'
        },
        expectation
      )?.type
    ).toBe('diagnostic')
  })

  test('rejects stale, malformed, and unknown diagnostic messages', () => {
    const base = {
      protocol: APPLICATION_DOM_BRIDGE_PROTOCOL,
      version: APPLICATION_DOM_BRIDGE_VERSION,
      nonce: expectation.nonce,
      generation: expectation.generation,
      type: 'select',
      designNodeId: 'node-1'
    }

    expect(parseApplicationDOMBridgeMessage({ ...base, nonce: 'stale' }, expectation)).toBeNull()
    expect(parseApplicationDOMBridgeMessage({ ...base, unexpected: true }, expectation)).toBeNull()
    expect(
      parseApplicationDOMBridgeMessage(
        { ...base, type: 'diagnostic', code: 'raw-selector-text' },
        expectation
      )
    ).toBeNull()
    expect(
      parseApplicationDOMBridgeMessage({ ...base, designNodeId: 'x'.repeat(257) }, expectation)
    ).toBeNull()
    expect(
      parseApplicationDOMBridgeMessage({ ...base, unexpected: 'x'.repeat(1100) }, expectation)
    ).toBeNull()
  })

  test('limits copied bindings and refuses duplicate node IDs or oversized selectors', () => {
    expect(
      validateApplicationDOMBridgeBindings([
        { designNodeId: 'node-1', runtimeSelector: '#one' },
        { designNodeId: 'node-1', runtimeSelector: '#two' }
      ])
    ).toBeNull()
    expect(
      validateApplicationDOMBridgeBindings([
        { designNodeId: 'node-1', runtimeSelector: `#${'a'.repeat(512)}` }
      ])
    ).toBeNull()
  })

  test('generates static code with only the checked ID and runtime selector', () => {
    const snippet = generateApplicationDOMBridgeSnippet(
      [{ designNodeId: 'node-1', runtimeSelector: '#save-button' }],
      ['http://localhost:1420']
    )

    expect(snippet).not.toBeNull()
    expect(snippet).toContain('node-1')
    expect(snippet).toContain('#save-button')
    expect(snippet).toContain('http://localhost:1420')
    expect(snippet).not.toContain('sourceFile')
    expect(snippet).not.toContain('symbol')
    expect(snippet).not.toContain('type: "configure"')
    expect(
      generateApplicationDOMBridgeSnippet(
        [{ designNodeId: 'node-1', runtimeSelector: '#save-button' }],
        ['null']
      )
    ).toBeNull()
    expect(
      generateApplicationDOMBridgeSnippet(
        [{ designNodeId: 'node-1', runtimeSelector: '#save-button' }],
        ['tauri://localhost']
      )
    ).not.toBeNull()
    expect(
      generateApplicationDOMBridgeSnippet(
        [{ designNodeId: 'node-1', runtimeSelector: '#save-button' }],
        ['tauri://localhost.evil']
      )
    ).toBeNull()
  })

  test('escapes script terminators in persisted node IDs and runtime selectors', () => {
    const snippet = generateApplicationDOMBridgeSnippet(
      [
        {
          designNodeId: 'node-</script><script>window.injected=true</script>',
          runtimeSelector: '</script><script>window.injected=true</script>'
        }
      ],
      ['http://localhost:1420']
    )

    expect(snippet).not.toBeNull()
    expect(snippet).not.toContain('</script>')
    expect(snippet).toContain('\\u003c/script>')
  })
})
