/**
 * Stdio MCP server for coding agents, attached to the running `bun run dev` app.
 *
 * The dev server keeps its discovery file in a private temporary directory; this picks the
 * most recent one, so an agent needs no address or token in its configuration.
 *
 * Only the compact tool set is exposed to keep the agent's context small; `bun run mcp --all`
 * exposes every tool, and OPENPENCIL_MCP_DISABLED_TOOLS overrides the choice.
 */
import { readdir, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'

import { createToolDescriptors } from '#mcp/tool/manifest'
import { toolsOutsideCompactProfile } from '#mcp/tool/profile'
import { readDiscoveryFile } from '#mcp/transport/discovery'

async function newestDiscoveryFile(): Promise<string | null> {
  const root = join(tmpdir(), 'open-pencil-mcp')
  const directories = await readdir(root).catch(() => [])
  const files = await Promise.all(
    directories.map(async (directory) => {
      const path = join(root, directory, 'mcp.json')
      const info = await stat(path).catch(() => null)
      return info ? { path, modified: info.mtimeMs } : null
    })
  )
  const found = files.filter((file) => file !== null).sort((a, b) => b.modified - a.modified)
  return found[0]?.path ?? null
}

if (!process.env.OPENPENCIL_MCP_DISCOVERY_PATH) {
  const discovery = await newestDiscoveryFile()
  if (discovery) process.env.OPENPENCIL_MCP_DISCOVERY_PATH = discovery
  else process.stderr.write('No running OpenPencil dev server found; start `bun run dev`.\n')
}

if (!process.argv.includes('--all') && process.env.OPENPENCIL_MCP_DISABLED_TOOLS === undefined) {
  const names = createToolDescriptors(true).map((tool) => tool.name)
  // Tools switched off in the app settings stay off.
  const disabledInApp = (await readDiscoveryFile())?.disabledTools ?? []
  process.env.OPENPENCIL_MCP_DISABLED_TOOLS = [
    ...disabledInApp,
    ...toolsOutsideCompactProfile(names)
  ].join(',')
}

await import('#mcp/stdio')
