import { computed, onBeforeUnmount, reactive, watch } from 'vue'

import { setCollaborationRelayURL } from '@/app/collab/transport'
import { useEditorStore } from '@/app/editor/active-store'
import { IS_BROWSER } from '@/constants'

import {
  fromWorkspaceManifest,
  loadWorkspaceSnapshot,
  saveWorkspaceSnapshot,
  subscribeToWorkspaceChanges
} from './storage'
import type { OnlookWorkspaceSnapshot } from './types'

export function useOnlookWorkspace() {
  const store = useEditorStore()
  const importedWorkspaceId = IS_BROWSER
    ? new URLSearchParams(window.location.search).get('workspaceId')
    : null
  const documentId = computed(() => importedWorkspaceId || store.state.documentName || 'default')
  const snapshot = reactive(loadInitialWorkspaceSnapshot(documentId.value))
  let applyingExternalChange = false
  let lastContentSignature = contentSignature(snapshot)
  setCollaborationRelayURL(
    collaborationRelayURL(snapshot.connectionMode, snapshot.serverUrl, documentId.value)
  )

  function replace(next: OnlookWorkspaceSnapshot) {
    const nextSignature = contentSignature(next)
    if (nextSignature === lastContentSignature) return
    lastContentSignature = nextSignature
    applyingExternalChange = true
    Object.assign(snapshot, next)
    setCollaborationRelayURL(
      collaborationRelayURL(next.connectionMode, next.serverUrl, documentId.value)
    )
    applyingExternalChange = false
  }

  const stopWatch = watch(
    snapshot,
    (next) => {
      if (applyingExternalChange) return
      const nextSnapshot = saveWorkspaceSnapshot(next, documentId.value)
      lastContentSignature = contentSignature(nextSnapshot)
      snapshot.updatedAt = nextSnapshot.updatedAt
      setCollaborationRelayURL(
        collaborationRelayURL(nextSnapshot.connectionMode, nextSnapshot.serverUrl, documentId.value)
      )
    },
    { deep: true }
  )
  const stopExternal = subscribeToWorkspaceChanges((next) => replace(next), documentId.value)
  onBeforeUnmount(() => {
    stopWatch()
    stopExternal()
  })

  return {
    snapshot,
    documentId,
    replace,
    save: () => saveWorkspaceSnapshot(snapshot, documentId.value)
  }
}

function loadInitialWorkspaceSnapshot(documentId: string) {
  if (IS_BROWSER) {
    const encodedManifest = new URLSearchParams(window.location.search).get('onlookManifest')
    if (encodedManifest) {
      try {
        const imported = fromWorkspaceManifest(encodedManifest)
        const saved = saveWorkspaceSnapshot(imported, documentId)
        const url = new URL(window.location.href)
        url.searchParams.delete('onlookManifest')
        window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`)
        return saved
      } catch (error) {
        console.warn('Ignoring invalid Onlook workspace manifest:', error)
      }
    }
  }
  return loadWorkspaceSnapshot(documentId)
}

function collaborationRelayURL(
  mode: OnlookWorkspaceSnapshot['connectionMode'],
  serverURL: string,
  workspaceId: string
) {
  if (mode !== 'server' || !serverURL.trim()) return null
  try {
    const url = new URL(serverURL)
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
    url.pathname = `${url.pathname.replace(/\/$/, '')}/collab`
    url.searchParams.set('workspaceId', workspaceId)
    return url.toString()
  } catch {
    return null
  }
}

function contentSignature(snapshot: OnlookWorkspaceSnapshot): string {
  const { updatedAt: _updatedAt, ...content } = snapshot
  return JSON.stringify(content)
}
