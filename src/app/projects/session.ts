export interface ProjectSessionIO<Document> {
  /** `null` when the project has never been saved. */
  read(projectId: string): Promise<Document | null>
  /** Put the document in the editor; `null` starts a fresh board. */
  apply(projectId: string, document: Document | null): Promise<void>
  /** Increases with every document change. */
  version(): number
  /** Capture the editor synchronously, then persist the capture. */
  write(projectId: string): Promise<void>
}

export interface ProjectSession {
  /** Load `projectId` into the editor. A newer call supersedes an older one. */
  open(projectId: string): Promise<boolean>
  /** Persist unsaved changes. No-op while loading. */
  save(): Promise<void>
  /** Forget any pending load; used when the owning view goes away. */
  close(): void
}

export function createProjectSession<Document>(io: ProjectSessionIO<Document>): ProjectSession {
  let generation = 0
  let ready: { projectId: string; savedVersion: number } | null = null
  // Loads and writes run one after another so a slow one can never overtake a newer one.
  let queue: Promise<unknown> = Promise.resolve()

  function enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = queue.then(task, task)
    queue = result.catch(() => undefined)
    return result
  }

  return {
    open(projectId) {
      const current = ++generation
      ready = null
      return enqueue(async () => {
        if (current !== generation) return false
        const document = await io.read(projectId)
        // The route moved on while the request was in flight.
        if (current !== generation) return false
        await io.apply(projectId, document)
        if (current !== generation) return false
        // A project without a saved document is written on the first save.
        ready = { projectId, savedVersion: document === null ? -1 : io.version() }
        return true
      })
    },
    save() {
      const target = ready
      if (!target) return Promise.resolve()
      const version = io.version()
      if (version === target.savedVersion) return Promise.resolve()
      // Captured now: the editor may hold another project by the time a queued task runs.
      const written = io.write(target.projectId)
      const previous = target.savedVersion
      target.savedVersion = version
      return enqueue(() =>
        written.catch((error: unknown) => {
          target.savedVersion = previous
          throw error
        })
      )
    },
    close() {
      generation++
      ready = null
    }
  }
}
