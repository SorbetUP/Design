<script setup lang="ts">
import { useHead } from '@unhead/vue'
import { useEventListener } from '@vueuse/core'
import { computed, onMounted, onUnmounted, provide, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { useI18n } from '@open-pencil/vue'

import { startMCPRuntime, stopMCPRuntime } from '@/app/automation/mcp/runtime'
import { startWebMCP } from '@/app/automation/webmcp/runtime'
import { exposeCollaborationActions } from '@/app/browser-bridge'
import { COLLAB_KEY, useCollab } from '@/app/collab/use'
import { createDemoShapes } from '@/app/demo/document'
import { setActiveProjectSession } from '@/app/projects/active'
import { createEditorProjectIO } from '@/app/projects/editor-io'
import { findProject, loadProjects } from '@/app/projects/repository'
import { createProjectSession } from '@/app/projects/session'
import { appRuntimeConfig } from '@/app/runtime/config'
import { appPreferences } from '@/app/settings/preferences/store'
import { useKeyboard } from '@/app/shell/keyboard/use'
import { openFileFromPath, useEditorMenu } from '@/app/shell/menu/use'
import { toast } from '@/app/shell/ui'
import {
  activeTab,
  createDocumentInCurrentTab,
  createHomeTab,
  createTab,
  getActiveStore,
  tabCount
} from '@/app/tabs'
import { isTauri } from '@/app/tauri/env'
import CommandPalette from '@/components/commands/CommandPalette.vue'
import EditorWorkspace from '@/components/editor/EditorWorkspace.vue'
import FontStatusBanner from '@/components/font-status/FontStatusBanner.vue'
import HomeWorkspace from '@/components/home/HomeWorkspace.vue'
import RenameSelectionDialog from '@/components/selection/RenameSelectionDialog.vue'
import TabBar from '@/components/TabBar.vue'

const route = useRoute()
const router = useRouter()
const { projects: projectMessages } = useI18n()
const createdInitialTab = tabCount() === 0
const shouldCreateHome =
  route.path === '/' &&
  !appRuntimeConfig.test &&
  !route.meta.demo &&
  (isTauri() || appRuntimeConfig.recentFiles)
let firstTab = activeTab.value
if (!firstTab) firstTab = shouldCreateHome ? createHomeTab() : createTab()
if (route.meta.projectWorkspace && firstTab.kind === 'home') {
  firstTab = createDocumentInCurrentTab()
}
if (createdInitialTab && route.meta.demo && !appRuntimeConfig.test) {
  void createDemoShapes(firstTab.store)
}

const projectID = computed(() => {
  if (!route.meta.projectWorkspace || typeof route.params.id !== 'string') return ''
  return route.params.id
})
const projectStore = firstTab.store
const projectAutosaveEnabled = computed(() => appPreferences.value.persistence.projectAutosave)
let projectSaveTimer: number | undefined

const projectSession = createProjectSession(createEditorProjectIO(projectStore))

function reportSaveError(error: unknown): void {
  console.error('[Projects] Could not save the project.', error)
  toast.error(projectMessages.value.saveFailed)
}

async function loadProjectRoute(projectId: string): Promise<void> {
  try {
    await loadProjects()
    if (!findProject(projectId)) {
      await router.replace('/')
      return
    }
    // Writes the starting board of a project that has never been saved.
    if (await projectSession.open(projectId)) await projectSession.save()
  } catch (error) {
    console.error('[Projects] Could not open the project.', error)
    toast.error(projectMessages.value.loadFailed)
  }
}

function flushProjectSave(): void {
  window.clearTimeout(projectSaveTimer)
  if (projectAutosaveEnabled.value) void projectSession.save().catch(reportSaveError)
}

setActiveProjectSession(projectSession)
if (projectID.value) void loadProjectRoute(projectID.value)

watch(projectID, (projectId) => {
  flushProjectSave()
  if (projectId) void loadProjectRoute(projectId)
  else projectSession.close()
})
watch(
  () => projectStore.state.sceneVersion,
  () => {
    window.clearTimeout(projectSaveTimer)
    if (!projectAutosaveEnabled.value || !projectID.value) return
    projectSaveTimer = window.setTimeout(flushProjectSave, 800)
  }
)
watch(projectAutosaveEnabled, (enabled) => {
  if (enabled) flushProjectSave()
})
// The last chance to persist when a tab is closed or hidden.
useEventListener(document, 'visibilitychange', () => {
  if (document.visibilityState === 'hidden') flushProjectSave()
})

useHead({ title: route.meta.demo ? 'Demo' : undefined })
useKeyboard()
useEditorMenu()

const collab = useCollab(getActiveStore)
provide(COLLAB_KEY, collab)
exposeCollaborationActions(collab)

useEventListener(
  document,
  'wheel',
  (event: WheelEvent) => {
    if (event.ctrlKey || event.metaKey) event.preventDefault()
  },
  { passive: false }
)

const fileAssociationCleanup = ref<(() => void) | null>(null)

interface PendingOpenFile {
  path: string
}

async function openPendingAssociatedFiles(): Promise<void> {
  const { invoke } = await import('@tauri-apps/api/core')
  const files = await invoke<PendingOpenFile[]>('take_pending_open')
  for (const file of files) await openFileFromPath(file.path)
}

async function bindAssociatedFileOpen(): Promise<void> {
  if (!isTauri()) return
  const { listen } = await import('@tauri-apps/api/event')
  fileAssociationCleanup.value = await listen('open-associated-files', () => {
    void openPendingAssociatedFiles().catch((error) => console.error('[Open With]', error))
  })
  await openPendingAssociatedFiles()
}

let stopWebMCP: (() => void) | undefined

onMounted(async () => {
  stopWebMCP = startWebMCP(getActiveStore)
  await startMCPRuntime(getActiveStore)

  try {
    await bindAssociatedFileOpen()
  } catch (error) {
    console.error('[Open With]', error)
  }
})

onUnmounted(() => {
  flushProjectSave()
  projectSession.close()
  setActiveProjectSession(null)
  stopWebMCP?.()
  void stopMCPRuntime()
  fileAssociationCleanup.value?.()
})
</script>

<template>
  <div data-test-id="editor-root" class="flex h-screen w-screen flex-col">
    <FontStatusBanner />
    <RenameSelectionDialog />
    <CommandPalette />
    <TabBar />
    <HomeWorkspace v-show="activeTab?.kind === 'home'" @new-document="createDocumentInCurrentTab" />
    <EditorWorkspace v-if="activeTab?.kind !== 'home'" />
  </div>
</template>
