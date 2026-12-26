<script setup lang="ts">
import { useHead } from '@unhead/vue'
import { useEventListener, useLocalStorage } from '@vueuse/core'
import { computed, onMounted, ref, useTemplateRef } from 'vue'
import { useRouter } from 'vue-router'

import { useI18n } from '@open-pencil/vue'

import { listProjects, type ProjectSort } from '@/app/projects/listing'
import {
  createProject,
  deleteProject,
  duplicateProject,
  loadProjects,
  projectPath,
  projects,
  renameProject
} from '@/app/projects/repository'
import type { Project, ProjectDevice } from '@/app/projects/types'
import { openSettingsDialog } from '@/app/settings/dialog'
import { toast } from '@/app/shell/ui'
import ProjectCard from '@/components/projects/ProjectCard.vue'
import ProjectDialog from '@/components/projects/ProjectDialog.vue'
import AppButton from '@/components/ui/button/AppButton.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppConfirmationDialog from '@/components/ui/dialog/AppConfirmationDialog.vue'
import AppInput from '@/components/ui/input/AppInput.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'

const router = useRouter()
const { projects: messages } = useI18n()
const query = ref('')
const sort = useLocalStorage<ProjectSort>('open-pencil:projects-sort', 'recent')
const loaded = ref(false)
const dialogOpen = ref(false)
const renaming = ref<Project | null>(null)
// Kept apart from `deleteOpen`: the dialog closes itself before reporting the confirmation.
const deleting = ref<Project | null>(null)
const deleteOpen = ref(false)
const searchField = useTemplateRef<{ focus: () => void }>('searchField')

const visible = computed(() => listProjects(projects.value, query.value, sort.value))
const sortOptions = computed(() => [
  { value: 'recent' as const, label: messages.value.sortRecent },
  { value: 'name' as const, label: messages.value.sortName }
])

useHead({ title: () => messages.value.title })
useEventListener(window, 'keydown', (event: KeyboardEvent) => {
  if (event.key.toLowerCase() !== 'k' || !(event.metaKey || event.ctrlKey)) return
  event.preventDefault()
  searchField.value?.focus()
})
onMounted(async () => {
  try {
    await loadProjects()
  } catch (error) {
    console.error('[Projects] Could not list the projects.', error)
    toast.error(messages.value.loadFailed)
  }
  loaded.value = true
})

async function run(action: () => Promise<unknown>): Promise<void> {
  try {
    await action()
  } catch (error) {
    console.error('[Projects] Action failed.', error)
    toast.error(messages.value.saveFailed)
  }
}

function startCreate(): void {
  renaming.value = null
  dialogOpen.value = true
}

function startRename(project: Project): void {
  renaming.value = project
  dialogOpen.value = true
}

function submit(name: string, device: ProjectDevice): void {
  const target = renaming.value
  void run(async () => {
    if (target) return renameProject(target.id, name)
    const project = await createProject(name, device)
    await router.push(projectPath(project.id))
  })
}

function startDelete(project: Project): void {
  deleting.value = project
  deleteOpen.value = true
}

function confirmDelete(): void {
  const target = deleting.value
  if (target) void run(() => deleteProject(target.id))
}
</script>

<template>
  <div class="h-screen w-screen overflow-auto bg-canvas text-surface">
    <main class="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">
      <header class="flex flex-wrap items-center gap-2">
        <h1 class="mr-auto text-base font-semibold">{{ messages.title }}</h1>
        <AppButton color="neutral" variant="ghost" @click="router.push('/editor')">
          {{ messages.openFile }}
        </AppButton>
        <IconButton :label="messages.settings" @click="openSettingsDialog()">
          <icon-lucide-settings class="size-4" />
        </IconButton>
        <AppButton variant="solid" data-test-id="new-project" @click="startCreate">
          <icon-lucide-plus class="size-3.5" /> {{ messages.newProject }}
        </AppButton>
      </header>

      <div v-if="projects.length" class="mt-5 flex flex-wrap gap-2">
        <div class="min-w-0 flex-1 sm:max-w-xs">
          <AppInput
            ref="searchField"
            v-model="query"
            type="search"
            :placeholder="messages.search"
            :aria-label="messages.search"
          />
        </div>
        <AppSelect
          v-model="sort"
          :options="sortOptions"
          :label="messages.sort"
          :ui="{ trigger: 'w-auto' }"
        />
      </div>

      <ul
        v-if="visible.length"
        class="mt-4 grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-3"
      >
        <ProjectCard
          v-for="project in visible"
          :key="project.id"
          :project="project"
          @rename="startRename"
          @duplicate="(target) => run(() => duplicateProject(target.id))"
          @delete="startDelete"
        />
      </ul>
      <p v-else-if="projects.length" class="mt-10 text-center text-xs text-muted">
        {{ messages.noResults }}
      </p>
      <div v-else-if="loaded" class="mt-24 text-center">
        <h2 class="text-sm font-medium">{{ messages.emptyTitle }}</h2>
        <p class="mt-1 text-xs text-muted">{{ messages.emptyDescription }}</p>
        <AppButton variant="solid" class="mt-4" @click="startCreate">
          {{ messages.newProject }}
        </AppButton>
      </div>
    </main>

    <ProjectDialog v-model:open="dialogOpen" :renaming="renaming?.name" @submit="submit" />
    <AppConfirmationDialog
      v-model:open="deleteOpen"
      tone="danger"
      :heading="messages.deleteTitle"
      :description="messages.deleteDescription({ name: deleting?.name ?? '' })"
      :cancel-label="messages.cancel"
      :confirm-label="messages.delete"
      @confirm="confirmDelete"
    />
  </div>
</template>
