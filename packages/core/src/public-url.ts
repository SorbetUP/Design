/// <reference types="vite/client" />

/** URL of a file the host app serves from its public folder, which may sit under a subpath. */
export function publicAssetURL(path: string): string {
  // Vite replaces the expression at build time; other runtimes have no `import.meta.env`.
  let base = '/'
  try {
    base = import.meta.env.BASE_URL
  } catch {
    base = '/'
  }
  return `${base.replace(/\/$/, '')}/${path.replace(/^\//, '')}`
}
