import type { DBSchema, IDBPDatabase } from 'idb'

import { defineAppDatabase, openAppDatabase } from '@/app/storage/idb/client'

import type { Project } from './types'

interface ProjectDatabase extends DBSchema {
  projects: { key: string; value: Project }
  /** Complete `.fig` files, so every page, component and variable survives. */
  documents: { key: string; value: Uint8Array }
}

const DATABASE = defineAppDatabase<ProjectDatabase>({
  name: 'open-pencil-projects',
  version: 1,
  callbacks: {
    upgrade(database) {
      database.createObjectStore('projects', { keyPath: 'id' })
      database.createObjectStore('documents')
    }
  }
})

let connection: Promise<IDBPDatabase<ProjectDatabase>> | null = null

export function projectDatabase(): Promise<IDBPDatabase<ProjectDatabase>> {
  connection ??= openAppDatabase(DATABASE)
  return connection
}

export async function closeProjectDatabase(): Promise<void> {
  if (!connection) return
  const database = await connection
  connection = null
  database.close()
}
