/**
 * The server has no accounts: it is a personal tool on this machine. These checks keep other
 * web pages and machines out of it.
 */
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]'])

export interface AccessPolicy {
  /** Host the server listens on; a non-loopback value is an explicit opt-in to LAN access. */
  host: string
  allowedOrigins: readonly string[]
}

function isLoopback(host: string): boolean {
  return LOOPBACK_HOSTS.has(host) || host === '::1'
}

/** Whether a request with these `Host` and `Origin` headers may be served. */
export function isAllowedRequest(
  policy: AccessPolicy,
  hostHeader: string | undefined,
  origin: string | undefined
): boolean {
  // A DNS rebinding page reaches loopback under its own host name.
  if (isLoopback(policy.host)) {
    const name = (hostHeader ?? '').replace(/:\d+$/, '')
    if (!LOOPBACK_HOSTS.has(name)) return false
  }
  // Browsers always send Origin on cross-origin requests; scripts and agents send none.
  return origin === undefined || policy.allowedOrigins.includes(origin)
}
