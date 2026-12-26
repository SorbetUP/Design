import type { ProjectSession } from './session'

let active: ProjectSession | null = null

export function setActiveProjectSession(session: ProjectSession | null): void {
  active = session
}

/** Write pending changes of the open project now, e.g. before leaving the editor. */
export function saveActiveProject(): Promise<void> {
  return active?.save() ?? Promise.resolve()
}
