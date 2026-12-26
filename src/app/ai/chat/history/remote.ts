import { isRecord, type JSONRequestInit } from '@/app/http/json'
import { workspaceRequest } from '@/app/integrations/onlook/api'
import { loadWorkspaceSnapshot } from '@/app/integrations/onlook/storage'

import { chatDocumentId, type ChatDocumentEditor } from './document'
import type { Conversation, ConversationMeta, ConversationStore } from './types'

type RemoteConnection = {
  serverURL: string
  documentId: string
  documentName: string
  previousDocumentId: string | null
}

function isConversationMeta(value: unknown): value is ConversationMeta {
  if (!isRecord(value)) return false
  return (
    typeof value.id === 'string' &&
    typeof value.documentId === 'string' &&
    typeof value.documentName === 'string' &&
    typeof value.title === 'string' &&
    (value.titleSource === 'fallback' ||
      value.titleSource === 'manual' ||
      value.titleSource === 'generated') &&
    typeof value.createdAt === 'string' &&
    typeof value.updatedAt === 'string' &&
    (value.profileId === null || typeof value.profileId === 'string') &&
    (value.backend === 'direct' || value.backend === 'acp' || value.backend === 'harness') &&
    typeof value.interrupted === 'boolean'
  )
}

function isConversation(value: unknown): value is Conversation {
  return isRecord(value) && isConversationMeta(value) && Array.isArray(value.messages)
}

function remoteConversation(
  conversation: Conversation,
  connection: RemoteConnection,
  localDocumentId: string
): Conversation {
  return {
    ...conversation,
    documentId: localDocumentId,
    documentName: connection.documentName
  }
}

function remoteMeta(
  conversation: ConversationMeta,
  connection: RemoteConnection,
  localDocumentId: string
): ConversationMeta {
  return {
    ...conversation,
    documentId: localDocumentId,
    documentName: connection.documentName
  }
}

export function createWorkspaceConversationStore(
  local: ConversationStore,
  editor: () => ChatDocumentEditor
): ConversationStore {
  let lastRemoteDocumentId: string | null = null

  function connection(): RemoteConnection | null {
    const documentName = editor().state.documentName
    const snapshot = loadWorkspaceSnapshot(documentName)
    const serverURL = snapshot.serverUrl.trim().replace(/\/$/, '')
    if (snapshot.connectionMode !== 'server' || !serverURL) return null
    const documentId = documentName || 'default'
    const previousDocumentId = lastRemoteDocumentId
    lastRemoteDocumentId = documentId
    return {
      serverURL,
      documentId,
      documentName,
      previousDocumentId
    }
  }

  function localDocumentId(): string {
    return chatDocumentId(editor())
  }

  function request(
    remote: RemoteConnection,
    path: string,
    init: JSONRequestInit = {}
  ): Promise<unknown> {
    return workspaceRequest(remote.serverURL, path, {
      errorMessage: 'Remote chat request failed',
      ...init
    })
  }

  return {
    async list() {
      const remote = connection()
      if (!remote) return local.list()
      const payload = await request(remote, `/api/chats/${encodeURIComponent(remote.documentId)}`)
      const localID = localDocumentId()
      const conversations =
        isRecord(payload) && Array.isArray(payload.conversations) ? payload.conversations : []
      return conversations.flatMap((value) => {
        if (!isConversationMeta(value)) return []
        return [remoteMeta(value, remote, localID)]
      })
    },
    async read(id) {
      const remote = connection()
      if (!remote) return local.read(id)
      const payload = await request(
        remote,
        `/api/chats/${encodeURIComponent(remote.documentId)}/${encodeURIComponent(id)}`
      )
      const conversation = isRecord(payload) ? payload.conversation : null
      if (!isConversation(conversation)) return null
      return remoteConversation(conversation, remote, localDocumentId())
    },
    async write(conversation) {
      const remote = connection()
      if (!remote) return local.write(conversation)
      await request(
        remote,
        `/api/chats/${encodeURIComponent(remote.documentId)}/${encodeURIComponent(conversation.id)}`,
        {
          method: 'PUT',
          body: {
            conversation: {
              ...conversation,
              documentId: remote.documentId,
              documentName: remote.documentName
            }
          }
        }
      )
    },
    async rename(id, title) {
      const remote = connection()
      if (!remote) return local.rename(id, title)
      await request(
        remote,
        `/api/chats/${encodeURIComponent(remote.documentId)}/${encodeURIComponent(id)}`,
        {
          method: 'PATCH',
          body: { title }
        }
      )
    },
    async remove(id) {
      const remote = connection()
      if (!remote) return local.remove(id)
      await request(
        remote,
        `/api/chats/${encodeURIComponent(remote.documentId)}/${encodeURIComponent(id)}`,
        {
          method: 'DELETE'
        }
      )
    },
    resolveFile: (handle) => local.resolveFile(handle),
    async reassignDocument(from, to, name) {
      const remote = connection()
      if (!remote) return local.reassignDocument(from, to, name)
      if (!remote.previousDocumentId || remote.previousDocumentId === remote.documentId) return
      await request(remote, '/api/chats/reassign', {
        method: 'POST',
        body: {
          from: remote.previousDocumentId,
          to: remote.documentId,
          name
        }
      })
    },
    async getSelected() {
      const remote = connection()
      if (!remote) return local.getSelected(localDocumentId())
      const payload = await request(remote, `/api/chats/${encodeURIComponent(remote.documentId)}`)
      return isRecord(payload) && typeof payload.selected === 'string' ? payload.selected : null
    },
    async select(_documentId, id) {
      const remote = connection()
      if (!remote) return local.select(localDocumentId(), id)
      await request(remote, `/api/chats/${encodeURIComponent(remote.documentId)}/selected`, {
        method: 'PUT',
        body: { conversationId: id }
      })
    }
  }
}
