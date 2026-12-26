import { describe, expect, test } from 'bun:test'

import {
  normalizedCoverageText,
  WebFontResolver,
  webFontSubsetsForText
} from '@open-pencil/core/text'

describe('web font coverage requests', () => {
  test('normalizes coverage without splitting supplementary code points', () => {
    expect(normalizedCoverageText('界A界𠀀A')).toBe(normalizedCoverageText('A界𠀀'))
    expect(Array.from(normalizedCoverageText('𠀀'))).toEqual(['𠀀'])
  })

  test('leaves unrelated requests alone while provider requests are pending', async () => {
    const resolver = new WebFontResolver()
    resolver.setEnabled({ google: true })
    const proxied: string[] = []
    const gate = Promise.withResolvers<Response>()
    const started = Promise.withResolvers<boolean>()
    resolver.setRemoteFetch(async (url) => {
      proxied.push(url)
      started.resolve(true)
      return gate.promise
    })
    const server = Bun.serve({ port: 0, fetch: () => new Response('app response') })
    try {
      const loading = resolver.listFamilies('google')
      await started.promise

      const response = await fetch(`http://127.0.0.1:${server.port}/api/auth/login`)

      expect(await response.text()).toBe('app response')
      expect(proxied.some((url) => url.includes('127.0.0.1'))).toBe(false)
      gate.resolve(new Response('{}', { status: 200 }))
      await loading
    } finally {
      await server.stop(true)
    }
  })

  test('aborts a font load queued behind an active provider request', async () => {
    const resolver = new WebFontResolver()
    resolver.setEnabled({ google: true })
    let requestStarted: (() => void) | null = null
    let releaseRequest: (() => void) | null = null
    const started = new Promise<void>((resolve) => {
      requestStarted = resolve
    })
    const blocked = new Promise<Response>((resolve) => {
      releaseRequest = () => resolve(new Response('{}', { status: 200 }))
    })
    resolver.setRemoteFetch(async () => {
      requestStarted?.()
      return blocked
    })
    const first = resolver.listFamilies('google')
    await started
    const abort = new AbortController()
    const queued = resolver.fetchFont(['Inter'], 'Regular', '', abort.signal)

    abort.abort()

    await expect(queued).rejects.toHaveProperty('name', 'AbortError')
    releaseRequest?.()
    await first
  })

  test('aborts promptly while provider resolution is pending', async () => {
    const resolver = new WebFontResolver()
    resolver.setEnabled({ google: true })
    let providerRequestStarted: (() => void) | null = null
    let releaseProviderRequest: (() => void) | null = null
    const started = new Promise<void>((resolve) => {
      providerRequestStarted = resolve
    })
    const blocked = new Promise<Response>((resolve) => {
      releaseProviderRequest = () => resolve(new Response('{}', { status: 200 }))
    })
    resolver.setRemoteFetch(async () => {
      providerRequestStarted?.()
      return blocked
    })
    const abort = new AbortController()
    const loading = resolver.fetchFont(['Inter'], 'Regular', '', abort.signal)
    await started

    abort.abort()

    await expect(loading).rejects.toHaveProperty('name', 'AbortError')
    releaseProviderRequest?.()
  })

  test('requests script-specific subsets instead of Latin only', () => {
    expect(webFontSubsetsForText('مرحبا')).toContain('arabic')
    expect(webFontSubsetsForText('한글')).toContain('korean')
    expect(webFontSubsetsForText('かな')).toContain('japanese')
    expect(webFontSubsetsForText('你好')).toEqual(
      expect.arrayContaining(['chinese-simplified', 'chinese-traditional', 'japanese'])
    )
  })
})
