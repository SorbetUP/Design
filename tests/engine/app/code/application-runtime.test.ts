import { describe, expect, it } from 'bun:test'

import {
  applicationBridgeBindingsMatch,
  confirmManualApplicationBridgeCopy,
  copyApplicationBridgeSnippet,
  resolveApplicationScreenURL,
  validateLocalApplicationURL
} from '@/app/code/application-runtime'

describe('application DOM bridge clipboard snapshot', () => {
  const bindings = [
    {
      designNodeId: 'node-1',
      runtimeSelector: '#save',
      sourceFile: 'src/App.vue',
      symbol: 'SaveButton'
    }
  ]

  it('stores a copy snapshot only when the clipboard reports success', async () => {
    const copyText = async (text: string) => text === 'bridge snippet'
    expect(await copyApplicationBridgeSnippet('bridge snippet', bindings, copyText)).toEqual({
      snippet: 'bridge snippet',
      bindings
    })
    expect(
      await copyApplicationBridgeSnippet('bridge snippet', bindings, async () => false)
    ).toBeNull()
    expect(
      await copyApplicationBridgeSnippet('bridge snippet', bindings, async () => {
        throw new Error('clipboard unavailable')
      })
    ).toBeNull()
  })

  it('accepts an explicit manual-copy confirmation snapshot', () => {
    expect(confirmManualApplicationBridgeCopy('bridge snippet', bindings)).toEqual({
      snippet: 'bridge snippet',
      bindings
    })
    expect(confirmManualApplicationBridgeCopy('', bindings)).toBeNull()
  })

  it('requires every copied binding field to remain current', () => {
    expect(applicationBridgeBindingsMatch(bindings, bindings)).toBe(true)
    for (const field of ['runtimeSelector', 'sourceFile', 'symbol', 'designNodeId'] as const) {
      const changed = [{ ...bindings[0], [field]: 'changed' }]
      expect(applicationBridgeBindingsMatch(bindings, changed)).toBe(false)
    }
    expect(applicationBridgeBindingsMatch(bindings, [])).toBe(false)
  })
})

describe('local application preview URL', () => {
  it('accepts an explicit local HTTP(S) origin', () => {
    expect(validateLocalApplicationURL(' http://localhost:5173/ ')).toEqual({
      ok: true,
      url: 'http://localhost:5173/'
    })
    expect(validateLocalApplicationURL('https://127.0.0.1:8443')).toEqual({
      ok: true,
      url: 'https://127.0.0.1:8443/'
    })
    expect(validateLocalApplicationURL('http://[::1]:3000')).toEqual({
      ok: true,
      url: 'http://[::1]:3000/'
    })
  })

  it.each([
    'https://example.com',
    'http://localhost.evil.example',
    'file:///tmp/app.html',
    ['java', 'script:alert(1)'].join(''),
    'http://user:password@localhost:5173'
  ])('rejects an unsafe application URL (%s)', (url) => {
    expect(validateLocalApplicationURL(url).ok).toBe(false)
  })

  it('rejects OpenPencil’s own origin', () => {
    expect(validateLocalApplicationURL('http://localhost:1420', 'http://localhost:1420').ok).toBe(
      false
    )
  })

  it('resolves Screen paths on the connected origin only', () => {
    expect(resolveApplicationScreenURL('http://localhost:5173/', '/projects/42')).toBe(
      'http://localhost:5173/projects/42'
    )
    expect(resolveApplicationScreenURL('http://localhost:5173/', '//example.com')).toBeNull()
    expect(resolveApplicationScreenURL('http://localhost:5173/', 'https://example.com')).toBeNull()
    expect(resolveApplicationScreenURL('http://localhost:5173/', null)).toBe(
      'http://localhost:5173/'
    )
  })

  it('requires and safely encodes values for parameterized Screen routes', () => {
    expect(resolveApplicationScreenURL('http://localhost:5173/', '/projects/:id')).toBeNull()
    expect(
      resolveApplicationScreenURL('http://localhost:5173/', '/projects/:id', {
        id: '123'
      })
    ).toBe('http://localhost:5173/projects/123')
    expect(
      resolveApplicationScreenURL('http://localhost:5173/', '/projects/:id', {
        id: 'a/b'
      })
    ).toBe('http://localhost:5173/projects/a%2Fb')
  })
})
