<script setup lang="ts">
import { computed, ref } from 'vue'

import { useEditorStore } from '@/app/editor/active-store'

const search = ref('')
const fileInput = ref<HTMLInputElement | null>(null)
const status = ref('')
const store = useEditorStore()

const imageNodes = computed(() => {
  void store.state.sceneVersion
  const query = search.value.trim().toLowerCase()
  return [...store.graph.nodes.values()].filter((node) => {
    if (node.type !== 'RECTANGLE') return false
    if (!node.fills.some((fill) => fill.type === 'IMAGE')) return false
    return !query || node.name.toLowerCase().includes(query)
  })
})

function selectImage(id: string): void {
  store.select([id])
}

async function placeFiles(files: FileList | File[]): Promise<void> {
  const imageFiles = Array.from(files).filter(
    (file) =>
      [
        'image/png',
        'image/jpeg',
        'image/webp',
        'image/gif',
        'image/avif',
        'image/svg+xml'
      ].includes(file.type) || file.name.toLowerCase().endsWith('.svg')
  )
  if (!imageFiles.length) {
    status.value = 'Choose a PNG, JPG, WebP, GIF, AVIF or SVG image.'
    return
  }
  const page = store.graph.getNode(store.state.currentPageId)
  if (!page) return
  try {
    await store.placeFiles(imageFiles, page.width / 2, page.height / 2)
    status.value = `${imageFiles.length} image${imageFiles.length === 1 ? '' : 's'} added to the canvas.`
  } catch (error) {
    status.value = error instanceof Error ? error.message : 'The image could not be added.'
  }
}

function handleDrop(event: DragEvent): void {
  void placeFiles(event.dataTransfer?.files ?? [])
}
</script>

<template>
  <section
    class="motion-panel-enter flex min-h-0 flex-1 flex-col overflow-hidden text-xs text-surface"
  >
    <div class="flex shrink-0 items-center gap-2 px-3 py-3">
      <label
        class="flex h-8 min-w-0 flex-1 items-center rounded-md border border-border bg-input px-2.5 transition-[border-color,box-shadow] duration-200 focus-within:border-accent focus-within:ring-1 focus-within:ring-accent/25"
      >
        <icon-lucide-search class="mr-2 size-3.5 shrink-0 text-muted" aria-hidden="true" />
        <input
          v-model="search"
          type="search"
          class="min-w-0 flex-1 bg-transparent text-xs outline-none placeholder:text-muted"
          placeholder="Search images and videos"
          aria-label="Search images and videos"
        />
      </label>
      <button
        type="button"
        class="grid size-8 shrink-0 place-items-center rounded-md border border-border bg-input text-surface transition-[border-color,color,transform,box-shadow] duration-200 hover:-translate-y-px hover:border-accent hover:text-accent hover:shadow-sm active:scale-95"
        aria-label="Upload image"
        @click="fileInput?.click()"
      >
        <icon-lucide-plus class="size-4" />
      </button>
      <input
        ref="fileInput"
        class="hidden"
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/avif,image/svg+xml"
        multiple
        @change="placeFiles(($event.target as HTMLInputElement).files ?? [])"
      />
    </div>

    <div class="flex items-center gap-1 px-3 pb-2 text-[11px] text-muted">
      <button type="button" class="hover:text-surface">Root</button>
      <icon-lucide-chevron-right class="size-3" aria-hidden="true" />
      <span class="font-medium text-surface">public</span>
    </div>

    <div
      class="flex min-h-0 flex-1 flex-col gap-3 overflow-auto px-3 pb-8 text-sm text-muted"
      @dragover.prevent
      @drop.prevent="handleDrop"
    >
      <button
        type="button"
        class="rounded-lg border border-dashed border-border px-3 py-5 text-center text-[11px] transition-colors hover:border-accent hover:bg-accent/5 hover:text-accent"
        @click="fileInput?.click()"
      >
        <icon-lucide-upload class="mx-auto mb-1.5 size-5" aria-hidden="true" />
        Drop images here or browse
      </button>
      <p v-if="status" class="text-[10px] text-accent" role="status">{{ status }}</p>
      <div v-if="imageNodes.length" class="grid grid-cols-2 gap-2">
        <button
          v-for="node in imageNodes"
          :key="node.id"
          type="button"
          class="flex min-h-20 flex-col items-start justify-end rounded-lg border border-border bg-input p-2 text-left transition-colors hover:border-accent hover:bg-hover"
          :aria-label="`Select image ${node.name}`"
          @click="selectImage(node.id)"
        >
          <icon-lucide-image class="mb-1 size-5 text-accent" aria-hidden="true" />
          <span class="w-full truncate text-[11px] text-surface">{{ node.name }}</span>
        </button>
      </div>
      <div v-else class="flex flex-1 flex-col items-center justify-center gap-2 px-2 text-center">
        <icon-lucide-image class="size-8" aria-hidden="true" />
        <span>{{
          search.trim() ? 'No images match your search' : 'No images in this page yet'
        }}</span>
      </div>
    </div>
  </section>
</template>
