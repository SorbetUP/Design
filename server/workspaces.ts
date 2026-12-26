import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

import { isRecord } from './json'

// Data directories created by earlier versions still hold account files. A workspace
// must never resolve to one of them; file systems may be case-insensitive.
const RESERVED_FILES = new Set([
  'users',
  'sessions',
  'organizations',
  'memberships',
  'groups',
  'group-memberships'
])

export function createWorkspaceStore(dataDirectory: string) {
  function path(id: string): string {
    const safeID = id.replace(/[^a-zA-Z0-9._-]/g, '_')
    const suffix = RESERVED_FILES.has(safeID.toLowerCase()) ? '.workspace.json' : '.json'
    return join(dataDirectory, `${safeID}${suffix}`)
  }

  async function read(id: string): Promise<unknown> {
    try {
      return JSON.parse(await readFile(path(id), 'utf8'))
    } catch (error) {
      if (isRecord(error) && error.code === 'ENOENT') return null
      throw error
    }
  }

  async function write(id: string, workspace: unknown): Promise<void> {
    await mkdir(dirname(path(id)), { recursive: true })
    await writeFile(path(id), JSON.stringify(workspace, null, 2), 'utf8')
  }

  return { read, write }
}
