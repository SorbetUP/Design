import { appRuntimeConfig } from '@/app/runtime/config'

import { joinTestCollabRoom } from './test'
import { joinTrysteroCollabRoom } from './trystero'
import type { JoinCollabRoom } from './types'

let configuredRelayURL: string | null = null

export function setCollaborationRelayURL(url: string | null): void {
  configuredRelayURL = url
}

function usesTestTransport(): boolean {
  return (
    Boolean(configuredRelayURL) ||
    (import.meta.env.DEV && appRuntimeConfig.collaborationTransport === 'test')
  )
}

export const joinCollabRoom: JoinCollabRoom = (roomId) =>
  usesTestTransport()
    ? joinTestCollabRoom(roomId, configuredRelayURL)
    : joinTrysteroCollabRoom(roomId)

export type { CollabRoomTransport, JoinCollabRoom } from './types'
