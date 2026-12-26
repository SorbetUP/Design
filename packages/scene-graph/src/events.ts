import type { Emitter } from 'nanoevents'

import type { SceneGraphEventHandlers, SceneGraphEvents } from './types'

export function bindNodeEvents(
  emitter: Emitter<SceneGraphEvents>,
  handlers: SceneGraphEventHandlers
): () => void {
  const unbinds = [
    handlers.screenModelUpdated
      ? emitter.on('screen-model:updated', handlers.screenModelUpdated)
      : null,
    handlers.created ? emitter.on('node:created', handlers.created) : null,
    handlers.restored ? emitter.on('node:restored', handlers.restored) : null,
    handlers.updated ? emitter.on('node:updated', handlers.updated) : null,
    handlers.previewUpdated ? emitter.on('node:previewUpdated', handlers.previewUpdated) : null,
    handlers.deleted ? emitter.on('node:deleted', handlers.deleted) : null,
    handlers.reparented ? emitter.on('node:reparented', handlers.reparented) : null,
    handlers.reordered ? emitter.on('node:reordered', handlers.reordered) : null
  ].filter((unbind): unbind is () => void => !!unbind)

  return () => {
    for (const unbind of unbinds) unbind()
  }
}
