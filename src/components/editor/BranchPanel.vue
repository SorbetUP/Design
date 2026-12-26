<script setup lang="ts">
import { onBeforeUnmount, ref, toRaw, watch } from 'vue'
import { useRoute } from 'vue-router'

import { useEditorStore, type EditorStore } from '@/app/editor/active-store'
import { loadBranchState, saveBranchState } from '@/app/editor/branch-storage'

type PageSnapshot = ReturnType<EditorStore['snapshotPage']>

interface BranchRecord {
  id: string
  name: string
  createdAt: number
  updatedAt: number
  snapshot: PageSnapshot
}

interface BranchState {
  branches: BranchRecord[]
  activeId: string
}

const store = useEditorStore()
const route = useRoute()
const routeDocumentKey = typeof route.params.id === 'string' ? route.params.id : ''
const documentKey =
  store.getStorageBinding()?.documentId ??
  store.getDocumentFilePath() ??
  (routeDocumentKey ? `route:${routeDocumentKey}` : `recovery:${store.getRecoveryId()}`)
const storageKey = `open-pencil:branches:${encodeURIComponent(documentKey)}`
const now = Date.now()
const initialState: BranchState = {
  branches: [
    {
      id: 'main',
      name: 'main',
      createdAt: now,
      updatedAt: now,
      snapshot: cloneSnapshot(store.snapshotPage())
    }
  ],
  activeId: 'main'
}

function isBranchState(value: unknown): value is BranchState {
  if (typeof value !== 'object' || value === null) return false
  if (!('activeId' in value) || !('branches' in value)) return false
  const branches = value.branches
  return (
    typeof value.activeId === 'string' &&
    Array.isArray(branches) &&
    branches.every(
      (branch) =>
        typeof branch === 'object' &&
        branch !== null &&
        'id' in branch &&
        'name' in branch &&
        'snapshot' in branch &&
        typeof branch.id === 'string' &&
        typeof branch.name === 'string'
    )
  )
}

const loadedState = loadBranchState<unknown>(storageKey, initialState)
const state: BranchState = isBranchState(loadedState) ? loadedState : initialState

const branches = ref(state.branches)
const activeBranchId = ref(state.activeId)
const newBranchName = ref('')
const addingBranch = ref(false)
const restoring = ref(false)

function cloneSnapshot(snapshot: PageSnapshot): PageSnapshot {
  return structuredClone(toRaw(snapshot))
}

function timeAgo(timestamp: number): string {
  const minutes = Math.max(0, Math.floor((Date.now() - timestamp) / 60_000))
  return minutes === 0 ? 'now' : `${minutes}m`
}

function saveActiveBranch(): void {
  const branch = branches.value.find((candidate) => candidate.id === activeBranchId.value)
  if (!branch) return
  branch.snapshot = cloneSnapshot(store.snapshotPage())
  branch.updatedAt = Date.now()
  state.branches = branches.value
  saveBranchState(storageKey, state)
}

function createBranch(): void {
  const name = newBranchName.value.trim()
  if (!name) return

  saveActiveBranch()
  const source = branches.value.find((branch) => branch.id === activeBranchId.value)
  if (!source) return
  const timestamp = Date.now()
  const branch: BranchRecord = {
    id: `branch-${crypto.randomUUID()}`,
    name,
    createdAt: timestamp,
    updatedAt: timestamp,
    snapshot: cloneSnapshot(source.snapshot)
  }
  branches.value = [...branches.value, branch]
  state.branches = branches.value
  state.activeId = branch.id
  activeBranchId.value = branch.id
  saveBranchState(storageKey, state)
  newBranchName.value = ''
  addingBranch.value = false
}

function checkoutBranch(id: string): void {
  if (id === activeBranchId.value) return
  const target = branches.value.find((branch) => branch.id === id)
  if (!target) return

  saveActiveBranch()
  restoring.value = true
  store.restorePageFromSnapshot(cloneSnapshot(target.snapshot))
  restoring.value = false
  activeBranchId.value = id
  state.activeId = id
  saveBranchState(storageKey, state)
}

watch(
  () => store.state.sceneVersion,
  () => {
    if (!restoring.value) saveActiveBranch()
  }
)

onBeforeUnmount(() => saveActiveBranch())
</script>

<template>
  <section class="flex min-h-0 flex-1 flex-col overflow-auto text-xs text-surface">
    <header class="flex items-center gap-2 border-b border-border px-4 py-4">
      <h2 class="text-sm font-medium">Branches</h2>
      <span class="text-xs text-muted">({{ branches.length }})</span>
    </header>

    <div class="flex flex-col gap-3 px-4 py-4">
      <div class="group flex flex-col gap-1">
        <button
          v-for="branch in branches"
          :key="branch.id"
          type="button"
          class="group flex items-center gap-2 rounded-lg border border-transparent px-2 py-1.5 text-left transition-colors hover:bg-input"
          :class="activeBranchId === branch.id ? 'border-border bg-input' : ''"
          :aria-current="activeBranchId === branch.id ? 'page' : undefined"
          :aria-label="`Switch to branch ${branch.name}`"
          @click="checkoutBranch(branch.id)"
        >
          <icon-lucide-circle-check
            v-if="activeBranchId === branch.id"
            class="size-4 shrink-0 text-emerald-400"
          />
          <icon-lucide-git-branch v-else class="size-4 shrink-0 text-muted" />
          <span class="min-w-0 flex-1">
            <span class="block truncate text-sm font-medium">{{ branch.name }}</span>
            <span class="block truncate text-[10px] text-muted">{{
              timeAgo(branch.updatedAt)
            }}</span>
          </span>
          <span
            class="grid size-7 place-items-center rounded-md text-muted opacity-0 transition-opacity group-hover:opacity-100"
            aria-hidden="true"
          >
            <icon-lucide-settings class="size-3" />
          </span>
        </button>

        <button
          type="button"
          class="mt-1 grid h-8 w-full place-items-center rounded-lg border border-dashed border-border/70 text-muted transition-colors hover:bg-input hover:text-accent focus-visible:border-accent focus-visible:text-accent"
          aria-label="Create branch"
          @click="addingBranch = !addingBranch"
        >
          <icon-lucide-plus class="size-4" />
        </button>

        <form v-if="addingBranch" class="mt-2 flex gap-2" @submit.prevent="createBranch">
          <input
            v-model="newBranchName"
            autofocus
            class="min-w-0 flex-1 rounded-md border border-border bg-input px-2.5 py-2 text-xs outline-none focus:border-accent"
            placeholder="feature/mobile"
            aria-label="New branch name"
          />
          <button type="submit" class="rounded-md bg-accent px-2.5 text-xs text-accent-foreground">
            Create
          </button>
        </form>
      </div>
    </div>
  </section>
</template>
