import { afterEach, describe, expect, test } from 'bun:test'

import { normalizeServerURL, requestJSON, RequestError } from '@/app/http/json'

const originalFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = originalFetch
})

function respond(body: string, status: number, seen: RequestInit[] = []): void {
  globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
    seen.push(init ?? {})
    return new Response(body, { status })
  }) as typeof fetch
}

describe('requestJSON', () => {
  test('serializes the body and returns the parsed payload', async () => {
    const seen: RequestInit[] = []
    respond('{"ok":true}', 200, seen)

    expect(await requestJSON('http://host/a', { method: 'POST', body: { a: 1 } })).toEqual({
      ok: true
    })
    expect(seen[0]?.body).toBe('{"a":1}')
    expect(new Headers(seen[0]?.headers).get('content-type')).toBe('application/json')
  })

  test('rejects with the server message and status', async () => {
    respond('{"error":"Invalid credentials"}', 401)

    const failure = await requestJSON('http://host/a').catch((error: unknown) => error)
    expect(failure).toBeInstanceOf(RequestError)
    expect(failure).toMatchObject({ message: 'Invalid credentials', status: 401 })
  })

  test('falls back to the caller message for non-JSON errors', async () => {
    respond('<html>', 502)

    expect(requestJSON('http://host/a', { errorMessage: 'Offline' })).rejects.toThrow(
      'Offline (HTTP 502)'
    )
  })

  test('normalizes trailing slashes', () => {
    expect(normalizeServerURL('  http://host:1//  ')).toBe('http://host:1')
  })
})
