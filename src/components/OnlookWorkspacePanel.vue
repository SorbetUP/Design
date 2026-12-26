<script setup lang="ts">
/* eslint-disable max-lines -- the workspace panel intentionally owns the complete workspace surface. */
import { useDebounceFn, useIntervalFn } from '@vueuse/core'
import { computed, onMounted, ref, watch } from 'vue'

import { parseColor } from '@open-pencil/core/color'
import { selectionToJSX } from '@open-pencil/core/design-jsx'
import type { VariableType, VariableValue } from '@open-pencil/scene-graph'

import { setCollaborationRelayURL } from '@/app/collab/transport'
import { useCollabInjected } from '@/app/collab/use'
import { downloadBlob } from '@/app/document/io/browser'
import { useEditorStore } from '@/app/editor/active-store'
import { normalizeServerURL } from '@/app/http/json'
import { workspaceRequest } from '@/app/integrations/onlook/api'
import { analyzeWorkspace, type WorkspaceCheckIssue } from '@/app/integrations/onlook/checks'
import { inlineImageReference } from '@/app/integrations/onlook/reference-data'
import {
  fromWorkspaceManifest,
  loadRemoteWorkspaceSnapshot,
  saveConfiguredWorkspaceServerURL,
  saveRemoteWorkspaceSnapshot,
  toWorkspaceManifest
} from '@/app/integrations/onlook/storage'
import type {
  OnlookReference,
  OnlookToken,
  WorkspaceReferenceKind
} from '@/app/integrations/onlook/types'
import { useOnlookWorkspace } from '@/app/integrations/onlook/use'
import { profileName } from '@/app/profile/store'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppInput from '@/components/ui/input/AppInput.vue'
import AppTextarea from '@/components/ui/input/AppTextarea.vue'
import Tip from '@/components/ui/overlay/Tip.vue'
import { IS_BROWSER } from '@/constants'

const { embedded = false } = defineProps<{ embedded?: boolean }>()

const store = useEditorStore()
const collab = useCollabInjected()
const { snapshot, documentId, replace } = useOnlookWorkspace()
const status = ref<'idle' | 'checking' | 'online' | 'offline'>('idle')
const statusMessage = ref('')
const dragActive = ref(false)
const tokenName = ref('')
const tokenValue = ref('')
const tokenCategory = ref<OnlookToken['category']>('color')
const importing = ref(false)
const commentDraft = ref('')
const checkIssues = ref<WorkspaceCheckIssue[]>([])
const checksRunAt = ref<string | null>(null)
type WorkspaceSection = 'context' | 'system' | 'references' | 'history'
const activeSection = ref<WorkspaceSection>('context')
const workspaceSections: Array<{ id: WorkspaceSection; label: string }> = [
  { id: 'context', label: 'Contexte' },
  { id: 'system', label: 'Design system' },
  { id: 'references', label: 'Références' },
  { id: 'history', label: 'Historique' }
]

const selectedNodeIds = computed(() => {
  void store.state.sceneVersion
  return [...store.state.selectedIds]
})
const selectedNodeNames = computed(() =>
  selectedNodeIds.value
    .map((id) => store.graph.nodes.get(id)?.name)
    .filter((name): name is string => !!name)
)
const components = computed(() => {
  void store.state.sceneVersion
  return [...store.graph.nodes.values()].filter(
    (node) => node.type === 'COMPONENT' || node.type === 'COMPONENT_SET'
  )
})
const checkErrorCount = computed(
  () => checkIssues.value.filter((issue) => issue.severity === 'error').length
)
const activePresets = computed(() => snapshot.responsivePresets.filter((preset) => preset.enabled))
const undoLabels = computed(() => {
  void store.state.sceneVersion
  return store.undo.undoLabels.toReversed().slice(-8)
})
const redoLabels = computed(() => {
  void store.state.sceneVersion
  return store.undo.redoLabels.slice(0, 8)
})
const persistRemote = useDebounceFn(async () => {
  if (snapshot.connectionMode !== 'server' || !normalizedServerURL()) return
  try {
    await saveRemoteWorkspaceSnapshot(normalizedServerURL(), documentId.value, snapshot)
  } catch (error) {
    status.value = 'offline'
    statusMessage.value =
      error instanceof Error ? error.message : 'Synchronisation serveur impossible.'
  }
}, 400)

const refreshRemote = async () => {
  if (snapshot.connectionMode !== 'server' || !normalizedServerURL()) return
  try {
    const remote = await loadRemoteWorkspaceSnapshot(normalizedServerURL(), documentId.value)
    if (remote && remote.updatedAt > snapshot.updatedAt) replace(remote)
  } catch (error) {
    status.value = 'offline'
    statusMessage.value =
      error instanceof Error ? error.message : 'Synchronisation serveur en attente.'
  }
}

useIntervalFn(refreshRemote, 2000)

const TOKEN_COLLECTION_NAME = 'Onlook tokens'

function variableTypeForToken(token: OnlookToken): VariableType {
  if (token.category === 'color') return 'COLOR'
  if (token.category === 'spacing') return 'FLOAT'
  return 'STRING'
}

function variableValueForToken(token: OnlookToken, type: VariableType): VariableValue {
  if (type === 'COLOR') return parseColor(token.value)
  if (type === 'FLOAT') {
    const value = Number.parseFloat(token.value)
    return Number.isFinite(value) ? value : 0
  }
  return token.value
}

function findTokenVariable(collectionId: string, token: OnlookToken) {
  return [...store.graph.variables.values()].find(
    (candidate) => candidate.collectionId === collectionId && candidate.name === token.name
  )
}

function syncTokensToSceneGraph(): void {
  if (snapshot.tokens.length === 0) return
  let collection = [...store.graph.variableCollections.values()].find(
    (candidate) => candidate.name === TOKEN_COLLECTION_NAME
  )
  if (!collection) collection = store.graph.createCollection(TOKEN_COLLECTION_NAME)
  const modeId = collection.defaultModeId

  for (const token of snapshot.tokens) {
    const type = variableTypeForToken(token)
    let variable = token.graphVariableId
      ? store.graph.variables.get(token.graphVariableId)
      : undefined
    if (!variable) variable = findTokenVariable(collection.id, token)
    if (!variable) {
      variable = store.graph.createVariable(
        token.name,
        type,
        collection.id,
        variableValueForToken(token, type)
      )
    }
    token.graphVariableId = variable.id
    if (variable.type !== type) continue
    variable.valuesByMode[modeId] = variableValueForToken(token, type)
  }
  store.requestRender()
  collab?.syncVariablesToYjs()
}

watch(
  snapshot,
  () => {
    void persistRemote()
  },
  { deep: true }
)

watch(
  () => snapshot.tokens,
  () => syncTokensToSceneGraph(),
  { deep: true, immediate: true }
)

function newId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID()}`
}

function setConnectionMode(mode: 'local' | 'server'): void {
  snapshot.connectionMode = mode
  if (mode === 'local') {
    collab?.disconnect()
    setCollaborationRelayURL(null)
    status.value = 'idle'
    statusMessage.value = 'Local uniquement — aucune donnée ne quitte cette app.'
  } else if (normalizedServerURL()) {
    void checkServer()
  }
}

function normalizedServerURL(): string {
  return normalizeServerURL(snapshot.serverUrl)
}

async function checkServer(): Promise<void> {
  const base = normalizedServerURL()
  if (!base) {
    status.value = 'offline'
    statusMessage.value = 'Ajoute l’adresse HTTP de ton serveur.'
    return
  }
  status.value = 'checking'
  statusMessage.value = ''
  collab?.disconnect()
  try {
    saveConfiguredWorkspaceServerURL(base)
    await workspaceRequest(base, '/api/health', { errorMessage: 'Serveur inaccessible' })
    const remote = await loadRemoteWorkspaceSnapshot(base, documentId.value)
    if (remote) replace(remote)
    else replace(await saveRemoteWorkspaceSnapshot(base, documentId.value, snapshot))
    const relay = new URL(`${base}/collab`)
    relay.searchParams.set('workspaceId', documentId.value)
    setCollaborationRelayURL(relay.toString())
    if (collab) {
      const roomId = `onlook:${documentId.value}`
      collab.connect(roomId)
      collab.syncAllNodesToYjs()
      collab.syncVariablesToYjs()
    }
    status.value = 'online'
    statusMessage.value = remote
      ? 'Serveur joignable, workspace chargé.'
      : 'Serveur joignable, nouveau workspace.'
  } catch (error) {
    status.value = 'offline'
    statusMessage.value = error instanceof Error ? error.message : 'Serveur inaccessible.'
  }
}

onMounted(() => {
  if (snapshot.connectionMode === 'server' && normalizedServerURL()) void checkServer()
})

function addToken(): void {
  const name = tokenName.value.trim()
  const value = tokenValue.value.trim()
  if (!name || !value) return
  snapshot.tokens.push({ id: newId('token'), name, value, category: tokenCategory.value })
  syncTokensToSceneGraph()
  tokenName.value = ''
  tokenValue.value = ''
}

function removeToken(id: string): void {
  const token = snapshot.tokens.find((candidate) => candidate.id === id)
  if (token?.graphVariableId) store.graph.removeVariable(token.graphVariableId)
  snapshot.tokens = snapshot.tokens.filter((token) => token.id !== id)
}

function organizeComponents(): void {
  const groups = new Map<string, string[]>()
  for (const component of components.value) {
    const parent = component.parentId ? store.graph.getNode(component.parentId) : null
    if (parent?.type === 'COMPONENT_SET') continue
    const family = component.name.split(/[/:]/, 1)[0]?.trim()
    if (!family || family === component.name.trim()) continue
    const ids = groups.get(family) ?? []
    ids.push(component.id)
    groups.set(family, ids)
  }
  const candidates = [...groups.values()].filter((ids) => ids.length > 1)
  if (candidates.length === 0) {
    statusMessage.value = 'Aucune famille de composants à regrouper.'
    return
  }
  store.undo.runBatch('Organize components', () => {
    for (const ids of candidates) {
      store.select(ids)
      store.createComponentSetFromComponents()
    }
  })
  statusMessage.value = `${candidates.length} famille(s) de composants organisée(s).`
}

function addComment(): void {
  const text = commentDraft.value.trim()
  if (!text) return
  snapshot.comments.unshift({
    id: newId('comment'),
    author: profileName.value,
    text,
    createdAt: new Date().toISOString(),
    resolved: false
  })
  commentDraft.value = ''
}

function toggleComment(id: string): void {
  const comment = snapshot.comments.find((candidate) => candidate.id === id)
  if (comment) comment.resolved = !comment.resolved
}

function togglePreset(id: string): void {
  const preset = snapshot.responsivePresets.find((candidate) => candidate.id === id)
  if (preset) preset.enabled = !preset.enabled
}

function referenceKindForFile(file: File): WorkspaceReferenceKind {
  if (file.type.startsWith('image/')) return 'image'
  if (/\.(tsx?|jsx?|vue|svelte|rs|swift)$/i.test(file.name)) return 'component'
  if (/\.(html?|css|fig|pen|json)$/i.test(file.name)) return 'interface'
  return 'file'
}

function addReference(reference: OnlookReference): void {
  const duplicate = snapshot.references.some(
    (candidate) =>
      (candidate.url && candidate.url === reference.url) || candidate.name === reference.name
  )
  if (!duplicate) snapshot.references.unshift(reference)
}

async function addDroppedFiles(files: FileList | File[]): Promise<void> {
  for (const file of Array.from(files).slice(0, 100)) {
    const relativePath =
      'webkitRelativePath' in file && typeof file.webkitRelativePath === 'string'
        ? file.webkitRelativePath
        : undefined
    const isTextReference =
      file.type.startsWith('text/') ||
      /\.(tsx?|jsx?|vue|svelte|rs|swift|html?|css|json|md)$/i.test(file.name)
    let content: string | undefined
    if (isTextReference && file.size <= 256_000) {
      content = (await file.text()).slice(0, 24_000)
    }
    addReference({
      id: newId('reference'),
      name: file.name,
      kind: referenceKindForFile(file),
      mimeType: file.type || undefined,
      size: file.size,
      path: relativePath || file.name,
      dataUrl: await inlineImageReference(file),
      relativePath,
      content,
      addedAt: new Date().toISOString()
    })
  }
}

async function addDroppedData(event: DragEvent): Promise<void> {
  dragActive.value = false
  const files = event.dataTransfer?.files
  if (files?.length) {
    await addDroppedFiles(files)
    return
  }
  const raw =
    event.dataTransfer?.getData('text/uri-list') || event.dataTransfer?.getData('text/plain')
  if (!raw) return
  for (const value of raw
    .split(/\r?\n/)
    .map((item) => item.trim())
    .filter(Boolean)) {
    try {
      const url = new URL(value)
      addReference({
        id: newId('reference'),
        name: url.hostname + url.pathname,
        kind: 'link',
        url: url.toString(),
        addedAt: new Date().toISOString()
      })
    } catch {
      continue
    }
  }
}

function removeReference(id: string): void {
  snapshot.references = snapshot.references.filter((reference) => reference.id !== id)
}

async function importManifest(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  importing.value = true
  try {
    replace(fromWorkspaceManifest(await file.text()))
  } catch {
    statusMessage.value = 'Manifest invalide.'
  } finally {
    importing.value = false
  }
}

function exportManifest(): void {
  const manifest = toWorkspaceManifest(snapshot)
  downloadBlob(new TextEncoder().encode(manifest), 'openpencil-workspace.json', 'application/json')
  sendManifestToOnlook(manifest)
}

const onlookBridgeOrigin = computed(() => {
  if (!IS_BROWSER) return ''
  const origin = new URLSearchParams(window.location.search).get('onlookOrigin')
  if (!origin) return ''
  try {
    return new URL(origin).origin
  } catch {
    return ''
  }
})

function getOnlookBridgeWindow(): Window | null {
  if (!IS_BROWSER) return null
  if (window.opener && !window.opener.closed) return window.opener
  if (window.parent !== window) return window.parent
  return null
}

function sendManifestToOnlook(manifest = toWorkspaceManifest(snapshot)): void {
  const bridgeWindow = getOnlookBridgeWindow()
  if (!onlookBridgeOrigin.value || !bridgeWindow) return
  bridgeWindow.postMessage(
    {
      type: 'openpencil-workspace-manifest',
      projectId: documentId.value,
      manifest
    },
    onlookBridgeOrigin.value
  )
}

function sendCodeToOnlook(format: 'design-jsx' | 'tailwind-jsx'): void {
  const bridgeWindow = getOnlookBridgeWindow()
  if (!onlookBridgeOrigin.value || !bridgeWindow) return
  const nodeIds = selectedNodeIds.value
  if (nodeIds.length === 0) {
    statusMessage.value = 'Sélectionne au moins un élément avant d’envoyer du code.'
    return
  }
  const code = selectionToJSX(
    nodeIds,
    store.graph,
    format === 'tailwind-jsx' ? 'tailwind' : 'openpencil'
  )
  bridgeWindow.postMessage(
    {
      type: 'openpencil-code-export',
      projectId: documentId.value,
      format,
      code,
      nodeIds,
      nodeNames: selectedNodeNames.value,
      sentAt: new Date().toISOString()
    },
    onlookBridgeOrigin.value
  )
  statusMessage.value = `Code ${format === 'tailwind-jsx' ? 'Tailwind' : 'Design JSX'} envoyé à Onlook.`
}

function labelForReference(reference: OnlookReference): string {
  if (reference.kind === 'link') return 'Lien'
  if (reference.kind === 'image') return 'Image'
  return reference.kind
}

function undo(): void {
  store.undo.undo()
}

function redo(): void {
  store.undo.redo()
}

function runWorkspaceChecks(): void {
  checkIssues.value = analyzeWorkspace({
    nodes: [...store.graph.nodes.values()].map((node) => ({
      id: node.id,
      type: node.type,
      name: node.name,
      parentId: node.parentId,
      characters:
        'characters' in node && typeof node.characters === 'string' ? node.characters : undefined
    })),
    tokens: snapshot.tokens
  })
  checksRunAt.value = new Date().toLocaleTimeString()
}
</script>

<template>
  <div :class="embedded ? 'flex flex-col' : 'flex min-h-0 flex-1 flex-col overflow-hidden'">
    <nav
      class="shrink-0 border-b border-border/80 bg-panel px-3 py-2"
      aria-label="Workspace sections"
    >
      <div class="grid grid-cols-4 gap-1" role="tablist">
        <button
          v-for="section in workspaceSections"
          :key="section.id"
          type="button"
          role="tab"
          :aria-selected="activeSection === section.id"
          class="min-w-0 rounded-md px-1.5 py-1.5 text-[10px] font-medium text-muted transition-colors hover:bg-hover hover:text-surface focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent"
          :class="activeSection === section.id ? 'bg-input text-surface shadow-inner' : ''"
          @click="activeSection = section.id"
        >
          <span class="block truncate">{{ section.label }}</span>
        </button>
      </div>
    </nav>

    <div
      :class="
        embedded ? 'pb-1' : 'scrollbar-thin min-h-0 flex-1 overflow-x-hidden overflow-y-auto pb-5'
      "
    >
      <template v-if="activeSection === 'context'">
        <section class="border-b border-border px-3 py-3">
          <div class="mb-2 flex items-center justify-between">
            <div>
              <h2 class="text-xs font-semibold text-surface">Connexion</h2>
            </div>
          </div>
          <div class="grid grid-cols-2 gap-1 rounded-md bg-input p-1 text-[11px]">
            <button
              type="button"
              class="rounded px-2 py-1.5 text-muted data-[active=true]:bg-surface data-[active=true]:text-inverted"
              :data-active="snapshot.connectionMode === 'local'"
              @click="setConnectionMode('local')"
            >
              Local
            </button>
            <button
              type="button"
              class="rounded px-2 py-1.5 text-muted data-[active=true]:bg-surface data-[active=true]:text-inverted"
              :data-active="snapshot.connectionMode === 'server'"
              @click="setConnectionMode('server')"
            >
              Serveur
            </button>
          </div>
          <div v-if="snapshot.connectionMode === 'server'" class="mt-2 flex gap-1.5">
            <AppInput
              v-model="snapshot.serverUrl"
              class="flex-1"
              placeholder="http://192.168.1.10:8787"
              type="url"
            />
            <AppButton size="xs" :loading="status === 'checking'" @click="checkServer"
              >Tester</AppButton
            >
          </div>
          <p
            v-if="statusMessage"
            class="mt-1.5 text-[10px]"
            :class="status === 'online' ? 'text-green-400' : 'text-muted'"
          >
            {{ statusMessage }}
          </p>
          <p v-else class="mt-2 text-[10px] text-muted">
            {{
              snapshot.connectionMode === 'local'
                ? 'Persistance dans ce navigateur.'
                : 'Le contexte et la collaboration passent par cette instance.'
            }}
          </p>
        </section>

        <section class="border-b border-border px-3 py-3">
          <div class="mb-2 flex items-center justify-between">
            <label class="text-[11px] font-medium text-surface">Commentaires</label>
            <span class="text-[10px] text-muted"
              >{{ snapshot.comments.filter((comment) => !comment.resolved).length }} ouverts</span
            >
          </div>
          <div class="flex gap-1.5">
            <AppInput
              v-model="commentDraft"
              class="flex-1"
              placeholder="Ajouter une note"
              @keyup.enter="addComment"
            />
            <AppButton size="xs" :disabled="!commentDraft.trim()" @click="addComment">+</AppButton>
          </div>
          <div v-if="snapshot.comments.length" class="mt-2 space-y-1">
            <button
              v-for="comment in snapshot.comments.slice(0, 8)"
              :key="comment.id"
              type="button"
              class="flex w-full items-start gap-2 rounded bg-input px-2 py-1.5 text-left text-[11px]"
              @click="toggleComment(comment.id)"
            >
              <span
                class="min-w-0 flex-1"
                :class="comment.resolved ? 'text-muted line-through' : 'text-surface'"
                >{{ comment.text }}</span
              >
              <span class="shrink-0 text-[9px] text-muted">{{ comment.author }}</span>
            </button>
          </div>
        </section>

        <section class="border-b border-border px-3 py-3">
          <label class="mb-1 block text-[11px] font-medium text-surface">Règles du projet</label>
          <AppTextarea
            v-model="snapshot.projectPrompt"
            :rows="4"
            placeholder="Règles de design, ton, couleurs, composants à réutiliser…"
          />
        </section>
      </template>

      <template v-else-if="activeSection === 'system'">
        <section class="border-b border-border px-3 py-3">
          <div class="mb-2 flex items-center justify-between">
            <label class="text-[11px] font-medium text-surface">Design tokens</label>
            <span class="text-[10px] text-muted">{{ snapshot.tokens.length }}</span>
          </div>
          <div class="grid grid-cols-[1fr_1fr_auto] gap-1.5">
            <AppInput v-model="tokenName" placeholder="space-md" />
            <AppInput v-model="tokenValue" placeholder="16px / #fff" />
            <AppButton
              size="xs"
              :disabled="!tokenName.trim() || !tokenValue.trim()"
              @click="addToken"
              >+</AppButton
            >
          </div>
          <select
            v-model="tokenCategory"
            class="mt-1.5 w-full rounded-md border border-border bg-input px-2 py-1.5 text-[11px] text-surface"
          >
            <option value="color">Couleur</option>
            <option value="typography">Typographie</option>
            <option value="spacing">Spacing</option>
            <option value="other">Autre</option>
          </select>
          <div v-if="snapshot.tokens.length" class="mt-2 space-y-1">
            <div
              v-for="token in snapshot.tokens"
              :key="token.id"
              class="flex items-center gap-2 rounded bg-input px-2 py-1.5 text-[11px]"
            >
              <span class="min-w-0 flex-1 truncate text-surface">{{ token.name }}</span>
              <code class="max-w-24 truncate text-muted">{{ token.value }}</code>
              <button
                type="button"
                class="text-muted hover:text-surface"
                @click="removeToken(token.id)"
              >
                ×
              </button>
            </div>
          </div>
        </section>

        <section class="border-b border-border px-3 py-3">
          <div class="mb-2 flex items-center justify-between">
            <label class="text-[11px] font-medium text-surface">Responsive</label>
            <span class="text-[10px] text-muted">{{ activePresets.length }} actifs</span>
          </div>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="preset in snapshot.responsivePresets"
              :key="preset.id"
              type="button"
              class="rounded border px-2 py-1 text-[10px]"
              :class="
                preset.enabled
                  ? 'border-accent bg-accent/10 text-accent'
                  : 'border-border text-muted'
              "
              @click="togglePreset(preset.id)"
            >
              {{ preset.name }} {{ preset.width }}×{{ preset.height }}
            </button>
          </div>
        </section>
      </template>

      <template v-else-if="activeSection === 'references'">
        <section class="border-b border-border px-3 py-3">
          <div class="mb-2 flex items-center justify-between">
            <div>
              <label class="text-[11px] font-medium text-surface">Références</label>
              <p class="mt-0.5 text-[10px] text-muted">
                Dépose une interface, un dossier, une image, un lien ou un composant.
              </p>
            </div>
            <span class="text-[10px] text-muted">{{ snapshot.references.length }}</span>
          </div>
          <div
            class="rounded-md border border-dashed border-border bg-input/40 px-3 py-4 text-center text-[11px] text-muted transition-colors"
            :class="dragActive ? 'border-accent bg-accent/10 text-accent' : ''"
            @dragenter.prevent="dragActive = true"
            @dragover.prevent="dragActive = true"
            @dragleave.prevent="dragActive = false"
            @drop.prevent="addDroppedData($event)"
          >
            <icon-lucide-upload class="mx-auto mb-1.5 size-4" />
            Glisse-dépose ici
          </div>
          <div v-if="snapshot.references.length" class="mt-2 space-y-1">
            <div
              v-for="reference in snapshot.references"
              :key="reference.id"
              class="flex items-center gap-2 rounded bg-input px-2 py-1.5 text-[11px]"
            >
              <icon-lucide-image v-if="reference.kind === 'image'" class="size-3 text-muted" />
              <icon-lucide-link v-else-if="reference.kind === 'link'" class="size-3 text-muted" />
              <icon-lucide-component v-else class="size-3 text-muted" />
              <Tip as-child :label="reference.url || reference.path">
                <span class="min-w-0 flex-1 truncate text-surface">{{ reference.name }}</span>
              </Tip>
              <span class="text-[9px] text-muted">{{ labelForReference(reference) }}</span>
              <button
                type="button"
                class="text-muted hover:text-surface"
                @click="removeReference(reference.id)"
              >
                ×
              </button>
            </div>
          </div>
        </section>

        <section v-if="components.length" class="border-b border-border px-3 py-3">
          <div class="mb-2 flex items-center justify-between">
            <label class="text-[11px] font-medium text-surface">Composants OpenPencil</label>
            <div class="flex items-center gap-1.5">
              <span class="text-[10px] text-muted">{{ components.length }}</span>
              <AppButton size="xs" :disabled="components.length < 2" @click="organizeComponents"
                >Organiser</AppButton
              >
            </div>
          </div>
          <div class="space-y-1">
            <div
              v-for="component in components"
              :key="component.id"
              class="flex items-center gap-2 rounded bg-input px-2 py-1.5 text-[11px]"
            >
              <icon-lucide-component class="size-3 text-accent" />
              <span class="min-w-0 flex-1 truncate text-surface">{{ component.name }}</span>
              <span class="text-[9px] text-muted">{{
                component.type === 'COMPONENT_SET' ? 'variants' : 'root'
              }}</span>
            </div>
          </div>
        </section>
      </template>

      <template v-else>
        <section class="border-b border-border px-3 py-3">
          <div class="mb-2 flex items-center justify-between">
            <label class="text-[11px] font-medium text-surface">Historique visuel</label>
            <div class="flex gap-1">
              <AppButton size="xs" :disabled="!store.undo.canUndo" @click="undo">Annuler</AppButton>
              <AppButton size="xs" :disabled="!store.undo.canRedo" @click="redo"
                >Rétablir</AppButton
              >
            </div>
          </div>
          <div v-if="undoLabels.length" class="space-y-1">
            <div
              v-for="(label, index) in undoLabels"
              :key="`undo-${index}-${label}`"
              class="rounded bg-input px-2 py-1 text-[11px] text-surface"
            >
              {{ label }}
            </div>
          </div>
          <p v-else class="text-[10px] text-muted">Aucune modification récente.</p>
          <p v-if="redoLabels.length" class="mt-1 text-[10px] text-muted">
            {{ redoLabels.length }} action(s) prête(s) à être rétablie(s)
          </p>
        </section>

        <section class="border-b border-border px-3 py-3">
          <div class="mb-2 flex items-center justify-between">
            <div>
              <label class="text-[11px] font-medium text-surface">Vérification</label>
              <p class="mt-0.5 text-[10px] text-muted">Graphe, composants, textes et tokens.</p>
            </div>
            <AppButton size="xs" @click="runWorkspaceChecks">Analyser</AppButton>
          </div>
          <p v-if="checksRunAt && checkIssues.length === 0" class="text-[10px] text-green-400">
            Aucun problème détecté · {{ checksRunAt }}
          </p>
          <p v-else-if="!checksRunAt" class="text-[10px] text-muted">Aucune analyse lancée.</p>
          <div v-else class="space-y-1">
            <p class="text-[10px]" :class="checkErrorCount ? 'text-red-400' : 'text-yellow-400'">
              {{ checkIssues.length }} problème(s), dont {{ checkErrorCount }} erreur(s)
            </p>
            <div
              v-for="issue in checkIssues.slice(0, 8)"
              :key="issue.id"
              class="rounded bg-input px-2 py-1 text-[10px] text-muted"
            >
              {{ issue.message }}
            </div>
          </div>
        </section>

        <section class="flex gap-1.5 px-3 py-3">
          <AppButton
            size="xs"
            class="flex-1"
            :loading="importing"
            @click="($refs.manifestInput as HTMLInputElement).click()"
          >
            Importer
          </AppButton>
          <AppButton size="xs" class="flex-1" @click="exportManifest">Exporter</AppButton>
          <AppButton
            v-if="onlookBridgeOrigin"
            size="xs"
            class="flex-1"
            @click="sendManifestToOnlook()"
          >
            Envoyer à Onlook
          </AppButton>
          <AppButton
            v-if="onlookBridgeOrigin"
            size="xs"
            class="flex-1"
            :disabled="selectedNodeIds.length === 0"
            @click="sendCodeToOnlook('tailwind-jsx')"
          >
            Code → Onlook
          </AppButton>
          <input
            ref="manifestInput"
            class="hidden"
            type="file"
            accept="application/json"
            @change="importManifest"
          />
        </section>
      </template>
    </div>
  </div>
</template>
