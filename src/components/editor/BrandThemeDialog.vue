<script setup lang="ts">
import { DialogDescription, DialogTitle } from 'reka-ui'
import { computed, ref } from 'vue'

import { inlineImageReference } from '@/app/integrations/onlook/reference-data'
import type {
  OnlookBrandTheme,
  OnlookReference,
  OnlookToken,
  OnlookWorkspaceSnapshot,
  WorkspaceReferenceKind
} from '@/app/integrations/onlook/types'
import { AppDialogRoot } from '@/components/ui/dialog'
import Tip from '@/components/ui/overlay/Tip.vue'

const open = defineModel<boolean>('open', { default: false })
const { snapshot: workspaceSnapshot } = defineProps<{ snapshot: OnlookWorkspaceSnapshot }>()

const snapshot = computed(() => workspaceSnapshot)
const themeId = computed(() => snapshot.value.activeThemeId ?? snapshot.value.themes[0]?.id ?? null)
const activeTheme = computed(
  () => snapshot.value.themes.find((theme) => theme.id === themeId.value) ?? null
)

const newTokenName = ref('')
const newTokenValue = ref('')
const newTokenCategory = ref<OnlookToken['category']>('color')
const referenceURL = ref('')
const referenceName = ref('')
const dragActive = ref(false)

function now(): string {
  return new Date().toISOString()
}

function updateTheme(changes: Partial<OnlookBrandTheme>): void {
  if (!activeTheme.value) return
  Object.assign(activeTheme.value, changes, { updatedAt: now() })
}

function createTheme(): void {
  const timestamp = now()
  const theme: OnlookBrandTheme = {
    id: `theme-${crypto.randomUUID()}`,
    name: `Theme ${snapshot.value.themes.length + 1}`,
    description: 'A reusable visual direction for this project.',
    guidance:
      'Describe the visual language, tone, spacing and composition rules the AI should preserve.',
    referenceIds: [],
    tokens: [],
    createdAt: timestamp,
    updatedAt: timestamp
  }
  snapshot.value.themes.unshift(theme)
  snapshot.value.activeThemeId = theme.id
}

function selectTheme(id: string): void {
  snapshot.value.activeThemeId = id
}

function deleteTheme(): void {
  const id = activeTheme.value?.id
  if (!id) return
  snapshot.value.themes = snapshot.value.themes.filter((theme) => theme.id !== id)
  snapshot.value.activeThemeId = snapshot.value.themes[0]?.id ?? null
}

function addToken(): void {
  if (!activeTheme.value) return
  const name = newTokenName.value.trim()
  const value = newTokenValue.value.trim()
  if (!name || !value) return
  activeTheme.value.tokens.push({
    id: `theme-token-${crypto.randomUUID()}`,
    name,
    value,
    category: newTokenCategory.value
  })
  activeTheme.value.updatedAt = now()
  newTokenName.value = ''
  newTokenValue.value = ''
}

function removeToken(id: string): void {
  if (!activeTheme.value) return
  activeTheme.value.tokens = activeTheme.value.tokens.filter((token) => token.id !== id)
  activeTheme.value.updatedAt = now()
}

function referenceKindForFile(file: File): WorkspaceReferenceKind {
  if (file.type.startsWith('image/')) return 'image'
  if (/\.(tsx?|jsx?|vue|svelte|rs|swift)$/i.test(file.name)) return 'component'
  if (/\.(html?|css|fig|pen|json|md)$/i.test(file.name)) return 'interface'
  return 'file'
}

async function addFile(file: File): Promise<void> {
  if (
    !activeTheme.value ||
    snapshot.value.references.some((reference) => reference.name === file.name)
  ) {
    return
  }
  const isTextReference =
    file.type.startsWith('text/') ||
    /\.(tsx?|jsx?|vue|svelte|rs|swift|html?|css|json|md)$/i.test(file.name)
  let content: string | undefined
  if (isTextReference && file.size <= 256_000) content = (await file.text()).slice(0, 24_000)
  const reference: OnlookReference = {
    id: `reference-${crypto.randomUUID()}`,
    name: file.name,
    kind: referenceKindForFile(file),
    mimeType: file.type || undefined,
    size: file.size,
    path: file.name,
    dataUrl: await inlineImageReference(file),
    content,
    addedAt: now()
  }
  snapshot.value.references.unshift(reference)
  activeTheme.value.referenceIds = [...new Set([...activeTheme.value.referenceIds, reference.id])]
  activeTheme.value.updatedAt = now()
}

async function addFiles(files: FileList | File[]): Promise<void> {
  for (const file of Array.from(files).slice(0, 20)) await addFile(file)
  dragActive.value = false
}

function addURL(): void {
  if (!activeTheme.value) return
  const url = referenceURL.value.trim()
  if (!/^https?:\/\//i.test(url)) return
  const fallbackName = (() => {
    try {
      return new URL(url).hostname.replace(/^www\./, '')
    } catch {
      return 'External reference'
    }
  })()
  const reference: OnlookReference = {
    id: `reference-${crypto.randomUUID()}`,
    name: referenceName.value.trim() || fallbackName,
    kind: 'link',
    url,
    addedAt: now()
  }
  snapshot.value.references.unshift(reference)
  activeTheme.value.referenceIds = [...new Set([...activeTheme.value.referenceIds, reference.id])]
  activeTheme.value.updatedAt = now()
  referenceURL.value = ''
  referenceName.value = ''
}

function themeReferences(theme: OnlookBrandTheme): OnlookReference[] {
  return theme.referenceIds.flatMap((id) => {
    const reference = snapshot.value.references.find((entry) => entry.id === id)
    return reference ? [reference] : []
  })
}

function removeReference(id: string): void {
  if (!activeTheme.value) return
  activeTheme.value.referenceIds = activeTheme.value.referenceIds.filter((entry) => entry !== id)
  activeTheme.value.updatedAt = now()
}

function dragPayload(event: DragEvent, payload: Record<string, unknown>, type: string): void {
  event.dataTransfer?.setData(type, JSON.stringify(payload))
  event.dataTransfer?.setData(
    'text/plain',
    String(payload.name ?? payload.value ?? 'Brand resource')
  )
  if (event.dataTransfer) event.dataTransfer.effectAllowed = 'copy'
}

function dragReference(event: DragEvent, reference: OnlookReference): void {
  dragPayload(
    event,
    {
      id: reference.id,
      name: reference.name,
      kind: reference.kind,
      url: reference.url,
      dataUrl: reference.dataUrl,
      content: reference.content,
      mimeType: reference.mimeType
    },
    'application/x-open-pencil-brand-reference'
  )
}

function dragToken(event: DragEvent, token: OnlookToken): void {
  dragPayload(
    event,
    { id: token.id, name: token.name, value: token.value, category: token.category },
    'application/x-open-pencil-theme-token'
  )
}

function applyTokenToSelection(token: OnlookToken): void {
  window.dispatchEvent(
    new CustomEvent('open-pencil-apply-brand-token', {
      detail: { name: token.name, value: token.value, category: token.category }
    })
  )
}

function applyReferenceToSelection(reference: OnlookReference): void {
  window.dispatchEvent(
    new CustomEvent('open-pencil-apply-brand-reference', {
      detail: {
        name: reference.name,
        kind: reference.kind,
        url: reference.url,
        dataUrl: reference.dataUrl,
        content: reference.content,
        mimeType: reference.mimeType
      }
    })
  )
}
</script>

<template>
  <AppDialogRoot
    v-model:open="open"
    size="xl"
    height="tall"
    :modal="false"
    :ui="{ overlay: 'pointer-events-none bg-black/20', content: 'pointer-events-auto' }"
    data-test-id="brand-theme-dialog"
  >
    <div class="flex min-h-0 flex-col overflow-hidden">
      <div class="flex shrink-0 items-start justify-between border-b border-border px-5 py-4">
        <div>
          <DialogTitle class="text-base font-medium text-surface">Brand themes</DialogTitle>
          <DialogDescription class="mt-1 max-w-2xl text-xs leading-relaxed text-muted">
            Build reusable visual direction. The active theme is automatically available to the AI
            and its resources can be dropped onto the board.
          </DialogDescription>
        </div>
        <button
          type="button"
          class="grid size-8 place-items-center rounded-md text-muted hover:bg-hover hover:text-surface"
          aria-label="Close brand themes"
          @click="open = false"
        >
          <icon-lucide-x class="size-4" />
        </button>
      </div>

      <div class="grid min-h-0 flex-1 grid-cols-[220px_minmax(0,1fr)]">
        <aside class="min-h-0 overflow-auto border-r border-border p-3">
          <div class="mb-2 flex items-center justify-between px-1">
            <span class="text-[10px] font-medium tracking-wider text-muted uppercase">Themes</span>
            <button
              type="button"
              class="grid size-7 place-items-center rounded-md text-muted hover:bg-input hover:text-surface"
              aria-label="Create theme"
              @click="createTheme"
            >
              <icon-lucide-plus class="size-3.5" />
            </button>
          </div>
          <div v-if="snapshot.themes.length" class="flex flex-col gap-1">
            <button
              v-for="theme in snapshot.themes"
              :key="theme.id"
              type="button"
              class="rounded-lg border px-3 py-3 text-left transition-colors"
              :class="
                theme.id === themeId
                  ? 'border-accent/60 bg-accent/10'
                  : 'border-border hover:bg-hover'
              "
              :aria-pressed="theme.id === themeId"
              @click="selectTheme(theme.id)"
            >
              <span class="block truncate text-xs font-medium text-surface">{{ theme.name }}</span>
              <span class="mt-1 block text-[10px] text-muted"
                >{{ theme.tokens.length }} tokens · {{ theme.referenceIds.length }} refs</span
              >
            </button>
          </div>
          <div
            v-else
            class="rounded-lg border border-dashed border-border px-3 py-5 text-center text-[11px] leading-relaxed text-muted"
          >
            No themes yet. Create one to start a reusable art direction.
          </div>
          <button
            type="button"
            class="mt-3 flex h-9 w-full items-center justify-center gap-1.5 rounded-md border border-border bg-input text-xs text-surface hover:border-accent"
            @click="createTheme"
          >
            <icon-lucide-plus class="size-3.5" /> New theme
          </button>
        </aside>

        <div v-if="activeTheme" class="min-h-0 overflow-auto p-5">
          <div class="mb-5 flex items-start justify-between gap-3">
            <div class="min-w-0 flex-1">
              <label class="mb-1 block text-[10px] font-medium tracking-wider text-muted uppercase"
                >Theme name</label
              >
              <input
                :value="activeTheme.name"
                class="h-9 w-full rounded-md border border-border bg-input px-2.5 text-sm text-surface outline-none focus:border-accent"
                aria-label="Theme name"
                @input="updateTheme({ name: ($event.target as HTMLInputElement).value })"
              />
            </div>
            <button
              type="button"
              class="mt-5 shrink-0 rounded-md border border-border px-2.5 py-2 text-[11px] text-muted hover:border-red-400/50 hover:text-red-300"
              @click="deleteTheme"
            >
              Delete
            </button>
          </div>

          <div class="grid gap-4 lg:grid-cols-2">
            <label class="block">
              <span class="mb-1 block text-[10px] font-medium tracking-wider text-muted uppercase"
                >Short description</span
              >
              <input
                :value="activeTheme.description"
                class="h-9 w-full rounded-md border border-border bg-input px-2.5 text-xs text-surface outline-none focus:border-accent"
                placeholder="Friendly, editorial, technical…"
                @input="updateTheme({ description: ($event.target as HTMLInputElement).value })"
              />
            </label>
            <label class="block">
              <span class="mb-1 block text-[10px] font-medium tracking-wider text-muted uppercase"
                >AI directive</span
              >
              <textarea
                :value="activeTheme.guidance"
                class="min-h-20 w-full resize-y rounded-md border border-border bg-input px-2.5 py-2 text-xs leading-relaxed text-surface outline-none focus:border-accent"
                placeholder="Rules for tone, composition, spacing and reuse…"
                @input="updateTheme({ guidance: ($event.target as HTMLTextAreaElement).value })"
              />
            </label>
          </div>

          <section class="mt-6 border-t border-border pt-5">
            <div class="mb-3 flex items-center justify-between">
              <div>
                <h3 class="text-sm font-medium text-surface">Theme tokens</h3>
                <p class="mt-1 text-[11px] text-muted">
                  Colors, fonts and spacing the AI should preserve.
                </p>
              </div>
              <span class="text-[10px] text-muted">{{ activeTheme.tokens.length }}</span>
            </div>
            <div class="mb-3 grid gap-2 sm:grid-cols-[1fr_1fr_120px_auto]">
              <input
                v-model="newTokenName"
                class="h-8 rounded-md border border-border bg-input px-2 text-xs text-surface outline-none focus:border-accent"
                placeholder="Token name"
                aria-label="New token name"
              />
              <input
                v-model="newTokenValue"
                class="h-8 rounded-md border border-border bg-input px-2 text-xs text-surface outline-none focus:border-accent"
                placeholder="#59E5D2 / Inter / 24px"
                aria-label="New token value"
              />
              <select
                v-model="newTokenCategory"
                class="h-8 rounded-md border border-border bg-input px-2 text-xs text-surface outline-none focus:border-accent"
                aria-label="New token category"
              >
                <option value="color">Color</option>
                <option value="typography">Typography</option>
                <option value="spacing">Spacing</option>
                <option value="other">Other</option>
              </select>
              <button
                type="button"
                class="h-8 rounded-md bg-accent px-3 text-xs font-medium text-accent-foreground disabled:opacity-40"
                :disabled="!newTokenName.trim() || !newTokenValue.trim()"
                @click="addToken"
              >
                Add
              </button>
            </div>
            <div
              v-if="activeTheme.tokens.length"
              class="divide-y divide-border rounded-lg border border-border"
            >
              <div
                v-for="token in activeTheme.tokens"
                :key="token.id"
                class="flex items-center gap-2 px-2.5 py-1.5"
              >
                <button
                  type="button"
                  class="flex min-w-0 flex-1 items-center gap-2 rounded-md px-1 py-0.5 text-left hover:bg-hover"
                  :aria-label="`Apply ${token.name} to selection`"
                  draggable="true"
                  @click="applyTokenToSelection(token)"
                  @dragstart="dragToken($event, token)"
                >
                  <span
                    class="size-3 shrink-0 rounded-full border border-border"
                    :style="
                      token.category === 'color' ? { backgroundColor: token.value } : undefined
                    "
                  />
                  <span class="min-w-0 flex-1 truncate text-xs text-surface">{{ token.name }}</span
                  ><span class="max-w-48 truncate text-[10px] text-muted">{{ token.value }}</span
                  ><span class="rounded bg-input px-1.5 py-0.5 text-[9px] text-muted">{{
                    token.category
                  }}</span>
                </button>
                <button
                  type="button"
                  class="text-muted hover:text-surface"
                  :aria-label="`Remove ${token.name}`"
                  @click="removeToken(token.id)"
                >
                  ×
                </button>
              </div>
            </div>
            <p
              v-else
              class="rounded-lg border border-dashed border-border px-3 py-4 text-center text-[11px] text-muted"
            >
              Add a token, then drag it onto a frame to apply it.
            </p>
          </section>

          <section class="mt-6 border-t border-border pt-5">
            <div class="mb-3 flex items-center justify-between">
              <div>
                <h3 class="text-sm font-medium text-surface">References & assets</h3>
                <p class="mt-1 text-[11px] text-muted">
                  Drop images, components, docs, sites or GitHub links. Drag an item onto the board
                  to use it.
                </p>
              </div>
              <span class="text-[10px] text-muted">{{ themeReferences(activeTheme).length }}</span>
            </div>
            <div class="grid gap-3 lg:grid-cols-2">
              <label
                class="flex min-h-24 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-border px-3 py-4 text-center text-[11px] text-muted transition-colors hover:border-accent hover:bg-accent/5"
                :class="dragActive ? 'border-accent bg-accent/10 text-accent' : ''"
                @dragenter.prevent="dragActive = true"
                @dragover.prevent="dragActive = true"
                @dragleave.prevent="dragActive = false"
                @drop.prevent="addFiles($event.dataTransfer?.files ?? [])"
              >
                <icon-lucide-upload class="mb-1.5 size-4" /><span class="font-medium"
                  >Drop files here</span
                ><span class="mt-1 text-[10px]">Images, fonts, components and documentation</span
                ><input
                  type="file"
                  multiple
                  class="hidden"
                  @change="addFiles(($event.target as HTMLInputElement).files ?? [])"
                />
              </label>
              <form
                class="rounded-lg border border-border bg-input/40 p-3"
                @submit.prevent="addURL"
              >
                <div class="mb-2 flex items-center gap-2 text-xs font-medium text-surface">
                  <icon-lucide-link class="size-3.5 text-accent" /> Add a website or GitHub
                  reference
                </div>
                <div class="flex gap-2">
                  <input
                    v-model="referenceURL"
                    type="url"
                    class="h-8 min-w-0 flex-1 rounded-md border border-border bg-input px-2 text-xs text-surface outline-none focus:border-accent"
                    placeholder="https://github.com/…"
                    aria-label="Reference URL"
                  /><button
                    type="submit"
                    class="h-8 rounded-md bg-accent px-2.5 text-xs text-accent-foreground"
                    :disabled="!referenceURL.trim()"
                  >
                    Add
                  </button>
                </div>
                <input
                  v-model="referenceName"
                  class="mt-2 h-8 w-full rounded-md border border-border bg-input px-2 text-xs text-surface outline-none focus:border-accent"
                  placeholder="Optional name"
                  aria-label="Reference name"
                />
              </form>
            </div>
            <div v-if="themeReferences(activeTheme).length" class="mt-3 grid gap-2 sm:grid-cols-2">
              <div
                v-for="reference in themeReferences(activeTheme)"
                :key="reference.id"
                class="flex items-center gap-2 rounded-lg border border-border bg-input/30 px-2.5 py-1.5"
              >
                <button
                  type="button"
                  class="flex min-w-0 flex-1 items-center gap-2 rounded-md px-1 py-0.5 text-left hover:bg-hover"
                  :aria-label="`Apply ${reference.name} to selection`"
                  draggable="true"
                  @click="applyReferenceToSelection(reference)"
                  @dragstart="dragReference($event, reference)"
                >
                  <img
                    v-if="reference.dataUrl"
                    :src="reference.dataUrl"
                    :alt="reference.name"
                    class="size-8 shrink-0 rounded object-cover"
                  /><span
                    v-else
                    class="grid size-8 shrink-0 place-items-center rounded bg-input text-accent"
                    ><icon-lucide-link
                      v-if="reference.kind === 'link'"
                      class="size-3.5" /><icon-lucide-component
                      v-else-if="reference.kind === 'component'"
                      class="size-3.5" /><icon-lucide-file-text v-else class="size-3.5" /></span
                  ><Tip as-child :label="reference.url || reference.path || reference.name">
                    <span class="min-w-0 flex-1 truncate text-[11px] text-surface">{{
                      reference.name
                    }}</span> </Tip
                  ><span class="shrink-0 text-[9px] text-muted">{{ reference.kind }}</span>
                </button>
                <button
                  type="button"
                  class="text-muted hover:text-surface"
                  :aria-label="`Remove ${reference.name}`"
                  @click="removeReference(reference.id)"
                >
                  ×
                </button>
              </div>
            </div>
            <p
              v-else
              class="mt-3 rounded-lg border border-dashed border-border px-3 py-4 text-center text-[11px] text-muted"
            >
              No references in this theme yet.
            </p>
          </section>
        </div>

        <div v-else class="flex min-h-0 items-center justify-center p-8 text-center">
          <div class="max-w-sm">
            <icon-lucide-palette class="mx-auto size-8 text-muted" />
            <h3 class="mt-3 text-sm font-medium text-surface">Create your first brand theme</h3>
            <p class="mt-1 text-xs leading-relaxed text-muted">
              A theme groups visual rules and references that the AI can reuse consistently.
            </p>
            <button
              type="button"
              class="mt-4 rounded-md bg-accent px-3 py-2 text-xs font-medium text-accent-foreground"
              @click="createTheme"
            >
              Create theme
            </button>
          </div>
        </div>
      </div>
    </div>
  </AppDialogRoot>
</template>
