<script setup lang="ts">
import { computed, ref } from 'vue'

import { colorToHex } from '@open-pencil/core/color'

import { useEditorStore } from '@/app/editor/active-store'
import { inlineImageReference } from '@/app/integrations/onlook/reference-data'
import type { OnlookReference, WorkspaceReferenceKind } from '@/app/integrations/onlook/types'
import { useOnlookWorkspace } from '@/app/integrations/onlook/use'
import Tip from '@/components/ui/overlay/Tip.vue'

import BrandThemeDialog from './BrandThemeDialog.vue'

type BrandView = 'overview' | 'colors' | 'fonts' | 'references'

const store = useEditorStore()
const { snapshot } = useOnlookWorkspace()
const view = ref<BrandView>('overview')
const themeDialogOpen = ref(false)
const dragActive = ref(false)
const fontSearch = ref('')
const newCollectionName = ref('')
const addingCollection = ref(false)

const fallbackPalette = [
  '#f8fafc',
  '#4cc3b1',
  '#56b9d7',
  '#4788ea',
  '#8b5cf6',
  '#c044dc',
  '#ef476f',
  '#f97316',
  '#f5b942',
  '#79c85b',
  '#39b89a',
  '#4e78d9'
].map((hex, index) => ({ id: `fallback-${index}`, name: `Brand ${index + 1}`, hex }))
const fallbackBrandGroups = [
  { name: 'Luna Accent', colors: ['#ffffff'] },
  { name: 'Primary', colors: ['#59e5d2', '#8b5cf6'] }
]
const defaultColorGroupNames = [
  'Slate',
  'Gray',
  'Zinc',
  'Neutral',
  'Stone',
  'Red',
  'Orange',
  'Amber',
  'Yellow',
  'Lime',
  'Green',
  'Emerald',
  'Teal',
  'Cyan',
  'Sky',
  'Blue',
  'Indigo',
  'Violet',
  'Purple',
  'Fuchsia',
  'Pink',
  'Rose'
]

const allCollections = computed(() => [...store.graph.variableCollections.values()])

const colorCollections = computed(() =>
  allCollections.value.filter((collection) =>
    collection.variableIds.some((id) => store.graph.variables.get(id)?.type === 'COLOR')
  )
)

const colorVariables = computed(() => {
  void store.state.sceneVersion
  return colorCollections.value.flatMap((collection) => {
    const modeId = store.graph.getActiveModeId(collection.id)
    return collection.variableIds
      .map((id) => store.graph.variables.get(id))
      .filter((variable): variable is NonNullable<typeof variable> => variable?.type === 'COLOR')
      .map((variable) => {
        const value = variable.valuesByMode[modeId]
        if (!value || typeof value !== 'object' || !('r' in value)) return null
        return {
          id: variable.id,
          name: variable.name,
          collectionId: collection.id,
          collectionName: collection.name,
          modeId,
          color: value,
          hex: colorToHex(value)
        }
      })
      .filter((color): color is NonNullable<typeof color> => color !== null)
  })
})

const paletteColors = computed(() =>
  colorVariables.value.length > 0 ? colorVariables.value.slice(0, 12) : fallbackPalette
)

const documentFonts = computed(() => {
  void store.state.sceneVersion
  const fonts = new Map<string, { family: string; weights: Set<number>; count: number }>()
  for (const node of store.graph.nodes.values()) {
    if (node.type !== 'TEXT') continue
    const family = node.fontFamily?.trim()
    if (!family) continue
    const current = fonts.get(family) ?? { family, weights: new Set<number>(), count: 0 }
    current.weights.add(node.fontWeight)
    current.count += 1
    fonts.set(family, current)
  }
  return [...fonts.values()]
})

const filteredFonts = computed(() => {
  const query = fontSearch.value.trim().toLowerCase()
  if (!query) return documentFonts.value
  return documentFonts.value.filter((font) => font.family.toLowerCase().includes(query))
})

function colorsForCollection(collectionId: string) {
  return colorVariables.value.filter((color) => color.collectionId === collectionId)
}

function addCollection(): void {
  const name = newCollectionName.value.trim()
  if (!name) return
  const collection = store.graph.createCollection(name)
  store.addCollection(collection)
  newCollectionName.value = ''
  addingCollection.value = false
}

function referenceKindForFile(file: File): WorkspaceReferenceKind {
  if (file.type.startsWith('image/')) return 'image'
  if (/\.(tsx?|jsx?|vue|svelte|rs|swift)$/i.test(file.name)) return 'component'
  if (/\.(html?|css|fig|pen|json)$/i.test(file.name)) return 'interface'
  return 'file'
}

async function addReference(file: File): Promise<void> {
  const isTextReference =
    file.type.startsWith('text/') ||
    /\.(tsx?|jsx?|vue|svelte|rs|swift|html?|css|json|md)$/i.test(file.name)
  let content: string | undefined
  if (isTextReference && file.size <= 256_000) content = (await file.text()).slice(0, 24_000)
  if (snapshot.references.some((reference) => reference.name === file.name)) return
  const reference: OnlookReference = {
    id: `reference-${crypto.randomUUID()}`,
    name: file.name,
    kind: referenceKindForFile(file),
    mimeType: file.type || undefined,
    size: file.size,
    path: file.name,
    dataUrl: await inlineImageReference(file),
    content,
    addedAt: new Date().toISOString()
  }
  snapshot.references.unshift(reference)
}

async function handleFiles(files: FileList | File[]): Promise<void> {
  for (const file of Array.from(files).slice(0, 20)) await addReference(file)
  dragActive.value = false
}

function removeReference(id: string): void {
  snapshot.references = snapshot.references.filter((reference) => reference.id !== id)
  for (const theme of snapshot.themes) {
    theme.referenceIds = theme.referenceIds.filter((referenceId) => referenceId !== id)
  }
}

function referenceLabel(reference: OnlookReference): string {
  if (reference.kind === 'image') return 'Image'
  if (reference.kind === 'component') return 'Component'
  if (reference.kind === 'interface') return 'Interface'
  return 'File'
}
</script>

<template>
  <section class="flex min-h-0 flex-1 flex-col overflow-auto text-xs text-surface">
    <template v-if="view === 'overview'">
      <div class="border-b border-border px-4 pt-4 pb-5">
        <div class="mb-3 flex items-center justify-between">
          <h2 class="text-sm font-normal">Brand Colors</h2>
          <span class="text-[10px] text-muted">{{ colorVariables.length }}</span>
        </div>
        <button
          v-if="paletteColors.length"
          type="button"
          class="grid h-10 w-full grid-cols-12 overflow-hidden rounded-lg border border-border bg-input transition-colors hover:border-accent"
          aria-label="View brand colors"
          @click="view = 'colors'"
        >
          <Tip
            as-child
            v-for="color in paletteColors"
            :key="color.id"
            :label="`${color.name} ${color.hex}`"
          >
            <span class="min-w-0" :style="{ backgroundColor: color.hex }" />
          </Tip>
        </button>
        <div
          v-else
          class="flex h-10 items-center justify-center rounded-lg border border-dashed border-border text-[11px] text-muted"
        >
          No brand colors yet
        </div>
        <button
          type="button"
          class="mt-3 h-10 w-full rounded-lg border border-border bg-input px-3 text-sm text-muted transition-colors hover:border-accent hover:text-surface"
          @click="view = 'colors'"
        >
          Manage brand colors
        </button>
      </div>

      <div class="border-b border-border px-4 pt-5 pb-6">
        <div class="mb-2 flex items-center justify-between">
          <h2 class="text-sm font-normal">Site Fonts</h2>
          <span class="text-[10px] text-muted">{{ documentFonts.length }}</span>
        </div>
        <div
          v-if="documentFonts.length"
          class="divide-y divide-border rounded-lg border border-border"
        >
          <div v-for="font in documentFonts.slice(0, 3)" :key="font.family" class="px-2.5 py-2.5">
            <div class="flex items-center justify-between gap-2">
              <span
                class="truncate text-sm"
                :style="{ fontFamily: `'${font.family}', sans-serif` }"
                >{{ font.family }}</span
              ><span class="shrink-0 text-[9px] text-muted">{{ font.count }} text</span>
            </div>
            <span class="text-[10px] text-muted"
              >Weights {{ [...font.weights].sort().join(', ') }}</span
            >
          </div>
        </div>
        <div
          v-else
          class="flex h-20 items-center justify-center rounded-lg border border-dashed border-border text-sm text-muted"
        >
          No fonts added
        </div>
        <button
          type="button"
          class="mt-3 h-10 w-full rounded-lg border border-border bg-input px-3 text-sm text-muted transition-colors hover:border-accent hover:text-surface"
          @click="view = 'fonts'"
        >
          Manage site fonts
        </button>
      </div>

      <div class="border-t border-border px-4 py-4">
        <div class="mb-2">
          <h2 class="text-sm font-normal">Reference library</h2>
          <p class="mt-1 text-[11px] text-muted">
            Reuse trusted projects and components in AI generations.
          </p>
        </div>
        <button
          type="button"
          class="h-10 w-full rounded-lg border border-border bg-input px-3 text-sm text-muted transition-colors hover:border-accent hover:text-surface"
          @click="view = 'references'"
        >
          Manage references
        </button>
      </div>

      <div class="border-t border-border px-4 py-4">
        <div class="mb-2 flex items-start justify-between gap-3">
          <div>
            <h2 class="text-sm font-normal">Brand themes</h2>
            <p class="mt-1 text-[11px] text-muted">
              Reusable visual directives for the AI and the board.
            </p>
          </div>
          <span
            v-if="snapshot.activeThemeId"
            class="rounded-full bg-accent/10 px-2 py-1 text-[9px] text-accent"
            >Active</span
          >
        </div>
        <div
          v-if="snapshot.themes.length"
          class="mb-2 rounded-lg border border-border bg-input/40 px-2.5 py-2"
        >
          <div class="truncate text-xs text-surface">
            {{
              snapshot.themes.find((theme) => theme.id === snapshot.activeThemeId)?.name ||
              'Choose a theme'
            }}
          </div>
          <div class="mt-1 text-[10px] text-muted">
            {{ snapshot.themes.length }} theme{{ snapshot.themes.length === 1 ? '' : 's' }}
            available
          </div>
        </div>
        <button
          type="button"
          class="h-10 w-full rounded-lg border border-border bg-input px-3 text-sm text-muted transition-colors hover:border-accent hover:text-surface"
          data-test-id="open-brand-themes"
          @click="themeDialogOpen = true"
        >
          Manage themes
        </button>
      </div>
    </template>

    <template v-else-if="view === 'references'">
      <header class="flex items-center gap-2 border-b border-border px-3 py-3">
        <button
          type="button"
          class="grid size-7 place-items-center rounded-md text-muted hover:bg-input hover:text-surface"
          aria-label="Back to Brand"
          @click="view = 'overview'"
        >
          <icon-lucide-arrow-left class="size-4" />
        </button>
        <div class="min-w-0">
          <h2 class="truncate text-sm font-medium">Reference library</h2>
          <p class="truncate text-[10px] text-muted">Drop reusable projects and components.</p>
        </div>
      </header>
      <div class="px-4 py-4">
        <label
          class="block cursor-pointer rounded-lg border border-dashed border-border px-3 py-5 text-center text-[11px] text-muted transition-colors hover:border-accent hover:text-accent"
          :class="dragActive ? 'border-accent bg-accent/10 text-accent' : ''"
          @dragenter.prevent="dragActive = true"
          @dragover.prevent="dragActive = true"
          @dragleave.prevent="dragActive = false"
          @drop.prevent="handleFiles($event.dataTransfer?.files ?? [])"
        >
          <icon-lucide-upload class="mx-auto mb-2 size-4" />
          <span class="block font-medium"
            >Drop interfaces, folders, images, components or links</span
          >
          <span class="mt-1 block text-[10px]"
            >Drop anything here. Files are added automatically to the reference library.</span
          >
          <input
            type="file"
            multiple
            class="hidden"
            @change="handleFiles(($event.target as HTMLInputElement).files ?? [])"
          />
        </label>
      </div>
      <div v-if="snapshot.references.length" class="border-t border-border px-4 py-4">
        <h3 class="mb-2 text-[11px] font-medium tracking-wide text-muted uppercase">References</h3>
        <div class="divide-y divide-border rounded-lg border border-border">
          <div
            v-for="reference in snapshot.references"
            :key="reference.id"
            class="flex items-center gap-2 px-2.5 py-2.5"
          >
            <icon-lucide-image
              v-if="reference.kind === 'image'"
              class="size-3.5 shrink-0 text-accent"
            /><icon-lucide-component
              v-else-if="reference.kind === 'component'"
              class="size-3.5 shrink-0 text-accent"
            /><icon-lucide-file-text v-else class="size-3.5 shrink-0 text-accent" /><Tip
              as-child
              :label="reference.path || reference.name"
            >
              <span class="min-w-0 flex-1 truncate text-[11px]">{{ reference.name }}</span> </Tip
            ><span class="shrink-0 text-[9px] text-muted">{{ referenceLabel(reference) }}</span
            ><button
              type="button"
              class="text-muted hover:text-surface"
              :aria-label="`Remove ${reference.name}`"
              @click="removeReference(reference.id)"
            >
              ×
            </button>
          </div>
        </div>
      </div>
    </template>

    <template v-else-if="view === 'colors'">
      <header class="flex items-center gap-2 border-b border-border px-3 py-2">
        <button
          type="button"
          class="grid size-7 place-items-center rounded-md text-muted hover:bg-input hover:text-surface"
          aria-label="Back to Brand"
          @click="view = 'overview'"
        >
          <icon-lucide-arrow-left class="size-4" />
        </button>
        <h2 class="text-sm font-normal">Brand Colors</h2>
      </header>
      <div class="flex flex-wrap gap-2 border-b border-border px-4 py-3">
        <button
          type="button"
          class="flex items-center gap-2 rounded-md bg-input px-3 py-2 text-xs font-medium text-surface"
        >
          <icon-lucide-sun class="size-3.5" />Light mode</button
        ><button
          type="button"
          class="flex items-center gap-2 rounded-md bg-input px-3 py-2 text-xs text-muted hover:text-surface"
        >
          <icon-lucide-moon class="size-3.5" />Dark mode
        </button>
      </div>
      <div class="flex flex-col gap-4 border-b border-border px-4 py-[18px]">
        <template v-if="colorCollections.length">
          <div v-for="collection in colorCollections" :key="collection.id">
            <h3 class="mb-2 text-sm font-medium">{{ collection.name }}</h3>
            <div class="grid grid-cols-6 gap-1.5">
              <button
                v-for="color in colorsForCollection(collection.id)"
                :key="color.id"
                type="button"
                class="aspect-square rounded-md border border-border shadow-inner"
                :style="{ backgroundColor: color.hex }"
                :aria-label="`Select ${color.name}`"
              />
            </div>
          </div>
        </template>
        <template v-else>
          <div v-for="group in fallbackBrandGroups" :key="group.name">
            <h3 class="mb-2 text-sm font-medium">{{ group.name }}</h3>
            <div class="flex gap-1.5">
              <button
                v-for="(color, index) in group.colors"
                :key="color"
                type="button"
                class="grid size-10 place-items-center rounded-md border border-border shadow-inner"
                :style="{ backgroundColor: color }"
                :aria-label="`Select ${group.name} ${index + 1}`"
              >
                <icon-lucide-plus
                  v-if="index === group.colors.length - 1"
                  class="size-4 text-white/80"
                /></button
              ><button
                type="button"
                class="grid size-10 place-items-center rounded-md border border-dashed border-border bg-input text-muted hover:text-surface"
                :aria-label="`Add ${group.name} color`"
              >
                <icon-lucide-plus class="size-4" />
              </button>
            </div>
          </div>
        </template>
        <form v-if="addingCollection" class="flex gap-2" @submit.prevent="addCollection">
          <input
            v-model="newCollectionName"
            autofocus
            class="min-w-0 flex-1 rounded-md border border-border bg-input px-2 py-1.5 text-xs outline-none focus:border-accent"
            placeholder="Brand colors"
            aria-label="New color group name"
          /><button type="submit" class="rounded-md bg-accent px-2 text-xs text-accent-foreground">
            Add
          </button>
        </form>
        <button
          v-else
          type="button"
          class="h-10 rounded-lg border border-border bg-input text-sm text-muted hover:border-accent hover:text-surface"
          @click="addingCollection = true"
        >
          Add a new group
        </button>
      </div>
      <div class="flex flex-col gap-4 px-4 py-[18px]">
        <h3 class="text-sm font-medium">Default Colors</h3>
        <div v-for="(group, groupIndex) in defaultColorGroupNames" :key="group">
          <h4 class="mb-2 text-xs text-muted">{{ group }}</h4>
          <div class="grid grid-cols-6 gap-1.5">
            <button
              v-for="step in 12"
              :key="step"
              type="button"
              class="aspect-square rounded-md border border-border"
              :style="{
                backgroundColor: `hsl(${groupIndex * 17} ${Math.min(90, 18 + step * 5)}% ${Math.max(10, 98 - step * 7)}%)`
              }"
              :aria-label="`${group} ${step}`"
            />
          </div>
        </div>
      </div>
    </template>

    <template v-else>
      <header class="flex items-center gap-2 border-b border-border px-3 py-2">
        <button
          type="button"
          class="grid size-7 place-items-center rounded-md text-muted hover:bg-input hover:text-surface"
          aria-label="Back to Brand"
          @click="view = 'overview'"
        >
          <icon-lucide-arrow-left class="size-4" />
        </button>
        <h2 class="text-sm font-normal">Fonts</h2>
      </header>
      <div class="border-b border-border px-4 py-3">
        <div class="flex items-center gap-2 rounded-md border border-border bg-input px-2.5">
          <icon-lucide-search class="size-3.5 text-muted" /><input
            v-model="fontSearch"
            class="h-9 min-w-0 flex-1 bg-transparent text-xs outline-none placeholder:text-muted"
            placeholder="Search for a new font..."
            aria-label="Search fonts"
          />
        </div>
      </div>
      <div class="flex flex-col gap-4 px-4 py-5">
        <div>
          <h3 class="mb-2 text-sm font-normal text-muted">Added fonts</h3>
          <div
            v-if="filteredFonts.length"
            class="divide-y divide-border rounded-lg border border-border"
          >
            <div v-for="font in filteredFonts" :key="font.family" class="px-2.5 py-2.5">
              <div class="flex items-center justify-between gap-2">
                <span
                  class="truncate text-sm"
                  :style="{ fontFamily: `'${font.family}', sans-serif` }"
                  >{{ font.family }}</span
                ><span class="text-[9px] text-muted">{{ font.count }} text</span>
              </div>
              <span class="text-[10px] text-muted"
                >Weights {{ [...font.weights].sort().join(', ') }}</span
              >
            </div>
          </div>
          <div
            v-else
            class="flex h-20 items-center justify-center rounded-lg border border-dashed border-border text-sm text-muted"
          >
            No fonts added
          </div>
        </div>
        <div>
          <h3 class="mb-2 text-sm font-normal text-muted">Browse new fonts</h3>
          <p class="text-[10px] leading-relaxed text-muted">
            Fonts used by OpenPencil text layers appear here. Add a text layer to make a font
            available to this document.
          </p>
        </div>
      </div>
    </template>
  </section>
  <BrandThemeDialog v-model:open="themeDialogOpen" :snapshot="snapshot" />
</template>
