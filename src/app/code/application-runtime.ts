export type LocalApplicationURLResult = { ok: true; url: string } | { ok: false; error: string }

export type ApplicationBridgeBindingSnapshot = {
  designNodeId: string
  runtimeSelector: string
  sourceFile: string
  symbol: string
}

export type ApplicationBridgeCopySnapshot = {
  snippet: string
  bindings: ApplicationBridgeBindingSnapshot[]
}

/** Copy a bridge snippet and only return a snapshot when the clipboard accepted it. */
export async function copyApplicationBridgeSnippet(
  snippet: string,
  bindings: readonly ApplicationBridgeBindingSnapshot[],
  copyText: (text: string) => boolean | Promise<boolean>
): Promise<ApplicationBridgeCopySnapshot | null> {
  if (!snippet) return null
  try {
    if (!(await copyText(snippet))) return null
  } catch {
    return null
  }
  return {
    snippet,
    bindings: bindings.map((binding) => ({ ...binding }))
  }
}

/** Accept a user-confirmed manual clipboard copy as a bridge snapshot. */
export function confirmManualApplicationBridgeCopy(
  snippet: string,
  bindings: readonly ApplicationBridgeBindingSnapshot[]
): ApplicationBridgeCopySnapshot | null {
  if (!snippet) return null
  return {
    snippet,
    bindings: bindings.map((binding) => ({ ...binding }))
  }
}

/** Ensure the live bindings still match the values included in the copied snippet. */
export function applicationBridgeBindingsMatch(
  snapshot: readonly ApplicationBridgeBindingSnapshot[],
  current: readonly ApplicationBridgeBindingSnapshot[]
): boolean {
  return (
    snapshot.length === current.length &&
    snapshot.every((binding, index) => {
      const next = current.at(index)
      return (
        binding.designNodeId === next?.designNodeId &&
        binding.runtimeSelector === next.runtimeSelector &&
        binding.sourceFile === next.sourceFile &&
        binding.symbol === next.symbol
      )
    })
  )
}

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])

/** Accept only an explicitly supplied HTTP(S) loopback URL for the read-only app preview. */
export function validateLocalApplicationURL(
  input: string,
  applicationOrigin?: string
): LocalApplicationURLResult {
  let url: URL
  try {
    url = new URL(input.trim())
  } catch {
    return {
      ok: false,
      error: 'Enter a complete local URL, such as http://localhost:5173.'
    }
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return {
      ok: false,
      error: 'The application preview accepts only HTTP or HTTPS URLs.'
    }
  }
  if (!LOOPBACK_HOSTS.has(url.hostname.toLowerCase())) {
    return {
      ok: false,
      error: 'Connect to a local server on localhost, 127.0.0.1, or ::1.'
    }
  }
  if (url.username || url.password) {
    return {
      ok: false,
      error: 'Credentials cannot be included in the application URL.'
    }
  }
  if (applicationOrigin && url.origin === applicationOrigin) {
    return {
      ok: false,
      error: 'Choose a project server with a different origin from OpenPencil.'
    }
  }

  url.hash = ''
  return { ok: true, url: url.toString() }
}

/** Resolve an explicit Screen route without allowing it to replace the connected local origin. */
export function resolveApplicationScreenURL(
  baseURL: string,
  route: string | null,
  routeParams: Readonly<Record<string, string>> = {}
): string | null {
  if (!route) return baseURL
  const normalizedRoute = route
    .trim()
    .replace(/:([A-Za-z][A-Za-z0-9_]*)/g, (_match, name: string) => {
      const value = new Map(Object.entries(routeParams)).get(name)
      return value === undefined || value.length === 0 ? `:${name}` : encodeURIComponent(value)
    })
  if (normalizedRoute.includes('/:') || normalizedRoute.endsWith(':')) return null
  if (!normalizedRoute.startsWith('/') || normalizedRoute.startsWith('//')) return null

  try {
    const base = new URL(baseURL)
    const target = new URL(normalizedRoute, base.origin)
    return target.origin === base.origin ? target.toString() : null
  } catch {
    return null
  }
}
