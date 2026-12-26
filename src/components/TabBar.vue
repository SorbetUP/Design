<script setup lang="ts">
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui'
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import IconRedo2 from '~icons/lucide/redo-2'
import IconSave from '~icons/lucide/save'
import IconSettings2 from '~icons/lucide/settings-2'
import IconUndo2 from '~icons/lucide/undo-2'

import { useI18n } from '@open-pencil/vue'

import { useEditorStore } from '@/app/editor/active-store'
import { saveActiveProject } from '@/app/projects/active'
import { openSettingsDialog } from '@/app/settings/dialog'
import { useDocumentNameRename } from '@/app/shell/menu/document-name'
import { activeTab } from '@/app/tabs'
import CollabPanel from '@/components/CollabPanel/CollabPanel.vue'
import WorkspaceModeToggle from '@/components/editor/WorkspaceModeToggle.vue'
import IconButton from '@/components/ui/button/IconButton.vue'

const store = useEditorStore()
const router = useRouter()
const route = useRoute()
const { menu, projects: projectMessages } = useI18n()
const { rename, editingName, startRename, commitRename } = useDocumentNameRename(store)
const nameInput = ref<HTMLInputElement | null>(null)
const projectOpen = ref(false)
const historyVersion = ref(0)
const stopHistoryListener = store.onEditorEvent('history:changed', () => {
  historyVersion.value += 1
})

const documentName = computed(() => {
  return activeTab.value?.store.state.documentName ?? 'OpenPencil'
})

const projectID = computed(() =>
  route.meta.projectWorkspace && typeof route.params.id === 'string' ? route.params.id : ''
)

const workspaceMode = computed({
  get: () => store.state.workspaceMode,
  set: (mode) => {
    store.state.workspaceMode = mode
    if (mode === 'design') store.state.activePropertiesPanel = 'design'
  }
})

const canUndo = computed(() => {
  void historyVersion.value
  return store.undo.canUndo
})
const canRedo = computed(() => {
  void historyVersion.value
  return store.undo.canRedo
})

function openProjectSelector(): void {
  void router.push('/projects')
}

function openProjectSelectorFromMenu(): void {
  openProjectSelector()
  projectOpen.value = false
}

function renameFromProjectMenu(): void {
  startRename()
  projectOpen.value = false
}

function openSettingsFromProjectMenu(): void {
  openSettingsDialog('workspace')
  projectOpen.value = false
}

function saveCurrentProject(): void {
  void saveActiveProject().catch((error) => {
    console.warn('[Projects] Could not save the project.', error)
  })
  projectOpen.value = false
}

watch(editingName, (editing) => {
  if (!editing) return
  void nextTick(() => nameInput.value?.focus())
})

onUnmounted(stopHistoryListener)
</script>

<template>
  <header
    v-if="activeTab"
    class="flex h-10 shrink-0 items-center bg-panel-secondary/60 px-0 backdrop-blur-xl"
  >
    <div class="flex min-w-0 flex-1 basis-0 items-center">
      <PopoverRoot v-model:open="projectOpen">
        <PopoverTrigger v-if="!editingName" as-child>
          <button
            type="button"
            aria-label="Ouvrir le menu du projet"
            data-test-id="app-logo"
            class="group flex h-8 min-w-0 items-center gap-2 rounded-lg px-2 text-left transition-colors hover:bg-hover data-[state=open]:bg-hover"
            @dblclick.stop="startRename"
          >
            <span
              class="grid size-6 shrink-0 place-items-center rounded-md bg-surface text-inverted transition-colors group-hover:bg-accent group-hover:text-inverted"
            >
              <icon-lucide-file-text class="size-3.5" aria-hidden="true" />
            </span>
            <span
              data-test-id="editor-document-name"
              class="max-w-[120px] truncate text-sm font-medium text-surface md:max-w-[180px] lg:max-w-[240px]"
            >
              {{ documentName }}
            </span>
            <icon-lucide-chevron-down
              class="size-3.5 shrink-0 text-muted transition-transform group-data-[state=open]:rotate-180"
              aria-hidden="true"
            />
          </button>
        </PopoverTrigger>
        <input
          v-else
          ref="nameInput"
          data-test-id="app-document-name-input"
          class="h-8 max-w-56 min-w-0 rounded-lg border border-accent bg-input px-2 text-sm font-medium text-surface outline-none"
          :value="documentName"
          @blur="commitRename($event)"
          @keydown="rename.onKeydown"
        />
        <PopoverPortal>
          <PopoverContent
            class="z-50 w-64 rounded-xl border border-border bg-panel p-1.5 shadow-xl"
            side="bottom"
            align="start"
            :side-offset="6"
          >
            <div class="px-2.5 py-2">
              <p class="text-[10px] text-muted">Projet actif</p>
              <p class="mt-0.5 truncate text-xs font-medium text-surface">{{ documentName }}</p>
            </div>
            <button
              type="button"
              class="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-surface transition-colors hover:bg-hover"
              @click="openProjectSelectorFromMenu"
            >
              <icon-lucide-folder-open class="size-3.5 text-muted" />
              Tous les projets
            </button>
            <button
              type="button"
              class="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-surface transition-colors hover:bg-hover"
              @click="renameFromProjectMenu"
            >
              <icon-lucide-pencil class="size-3.5 text-muted" />
              Renommer
            </button>
            <button
              v-if="projectID"
              type="button"
              class="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-surface transition-colors hover:bg-hover"
              data-test-id="save-project"
              @click="saveCurrentProject"
            >
              <IconSave class="size-3.5 text-muted" />
              {{ menu.save }}
            </button>
            <div class="my-1 border-t border-border" />
            <button
              type="button"
              class="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-surface transition-colors hover:bg-hover"
              @click="openSettingsFromProjectMenu"
            >
              <IconSettings2 class="size-3.5 text-muted" />
              Réglages
            </button>
          </PopoverContent>
        </PopoverPortal>
      </PopoverRoot>
    </div>

    <div class="flex flex-1 items-center justify-center">
      <WorkspaceModeToggle v-model="workspaceMode" :inline="true" />
    </div>

    <div class="mr-2 flex flex-1 basis-0 items-center justify-end gap-1.5">
      <CollabPanel compact />
      <IconButton
        :label="projectMessages.settings"
        class="text-muted hover:text-surface"
        data-test-id="open-settings"
        @click="openSettingsDialog()"
      >
        <IconSettings2 class="size-4" />
      </IconButton>
      <IconButton
        label="Undo"
        :disabled="!canUndo"
        class="text-muted hover:text-surface"
        @click="store.undo.undo()"
      >
        <IconUndo2 class="size-4" />
      </IconButton>
      <IconButton
        label="Redo"
        :disabled="!canRedo"
        class="text-muted hover:text-surface"
        @click="store.undo.redo()"
      >
        <IconRedo2 class="size-4" />
      </IconButton>
    </div>
  </header>
</template>
