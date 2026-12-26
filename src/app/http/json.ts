export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

export class RequestError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'RequestError'
    this.status = status
  }
}

export interface JSONRequestInit {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  /** Serialized as a JSON request body. */
  body?: unknown
  headers?: Record<string, string>
  /** Shown when the server does not provide an `error` message. */
  errorMessage?: string
}

export function normalizeServerURL(value: string): string {
  return value.trim().replace(/\/+$/, '')
}

/** Perform a JSON request and reject on any non-2xx response. */
export async function requestJSON(url: string, init: JSONRequestInit = {}): Promise<unknown> {
  const { method = 'GET', body, headers, errorMessage = 'Request failed' } = init
  const response = await fetch(url, {
    method,
    headers: {
      Accept: 'application/json',
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...headers
    },
    body: body === undefined ? undefined : JSON.stringify(body)
  })
  const payload: unknown = await response.json().catch(() => null)
  if (response.ok) return payload
  const message =
    isRecord(payload) && typeof payload.error === 'string'
      ? payload.error
      : `${errorMessage} (HTTP ${response.status})`
  throw new RequestError(message, response.status)
}
