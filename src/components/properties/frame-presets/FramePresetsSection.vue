<script setup lang="ts">
import { computed, ref } from 'vue'

import { useI18n } from '@open-pencil/vue'

import { useEditorStore } from '@/app/editor/active-store'
import {
  FRAME_PRESET_CATEGORIES,
  INTERFACE_BOARD_PRESETS,
  type FramePreset
} from '@/app/editor/frame-presets'
import {
  AppDialogBody,
  AppDialogFooter,
  AppDialogHeader,
  AppDialogRoot
} from '@/components/ui/dialog'

const store = useEditorStore()
const { panels } = useI18n()
const customOpen = ref(false)
const customName = ref('Custom interface')
const customWidth = ref(1440)
const customHeight = ref(900)
const presetSearch = ref('')
const expandedCategories = ref(new Set(['interface', 'phone']))

const presetGroups = computed(() => [
  { id: 'interface', label: 'Interface', presets: INTERFACE_BOARD_PRESETS },
  ...FRAME_PRESET_CATEGORIES.map((category) => ({
    id: category.id,
    label: panels.value[category.labelKey],
    presets: category.presets
  }))
])

const filteredGroups = computed(() => {
  const query = presetSearch.value.trim().toLocaleLowerCase()
  return presetGroups.value
    .map((group) => ({
      ...group,
      presets: group.presets.filter((preset) => {
        if (!query) return true
        return `${preset.name} ${preset.width} ${preset.height}`.toLocaleLowerCase().includes(query)
      })
    }))
    .filter((group) => group.presets.length > 0)
})

function isCategoryExpanded(id: string) {
  return presetSearch.value.trim().length > 0 || expandedCategories.value.has(id)
}

function toggleCategory(id: string) {
  const next = new Set(expandedCategories.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  expandedCategories.value = next
}

function createFrame(preset: FramePreset) {
  store.createFrameFromPreset(preset)
}

function openCustomFrame() {
  customOpen.value = true
}

function createCustomFrame() {
  const width = Math.max(1, Math.min(10000, Math.round(customWidth.value)))
  const height = Math.max(1, Math.min(10000, Math.round(customHeight.value)))
  createFrame({
    id: 'custom-interface',
    name: customName.value.trim() || 'Custom interface',
    width,
    height
  })
  customOpen.value = false
}
</script>

<template>
  <section :aria-label="panels.frame">
    <div class="flex h-10 items-center border-b border-border px-3">
      <span role="heading" aria-level="2" class="text-[11px] font-semibold text-surface">
        {{ panels.frame }}
      </span>
      <button
        type="button"
        data-test-id="frame-preset-custom"
        class="ml-auto rounded px-1.5 py-1 text-[10px] text-accent hover:bg-hover"
        @click="openCustomFrame"
      >
        Custom
      </button>
    </div>

    <div class="border-b border-border px-3 py-2">
      <label
        class="flex h-8 items-center gap-2 rounded-md border border-border bg-input px-2 text-[11px] text-muted focus-within:border-accent"
      >
        <icon-lucide-search class="size-3.5 shrink-0" aria-hidden="true" />
        <input
          v-model="presetSearch"
          type="search"
          autocomplete="off"
          placeholder="Search frames"
          aria-label="Search frame presets"
          data-test-id="frame-preset-search"
          class="min-w-0 flex-1 bg-transparent text-surface outline-none placeholder:text-muted"
        />
      </label>
    </div>

    <div v-if="filteredGroups.length === 0" class="px-3 py-8 text-center text-[11px] text-muted">
      No frame preset matches “{{ presetSearch }}”.
    </div>

    <section v-for="group in filteredGroups" :key="group.id" class="border-b border-border">
      <button
        type="button"
        class="flex h-9 w-full items-center gap-1.5 px-3 text-left text-[11px] text-surface hover:bg-hover"
        :aria-expanded="isCategoryExpanded(group.id)"
        @click="toggleCategory(group.id)"
      >
        <icon-lucide-chevron-right
          class="size-3 shrink-0 transition-transform"
          :class="isCategoryExpanded(group.id) ? 'rotate-90' : ''"
          aria-hidden="true"
        />
        <span class="min-w-0 flex-1 truncate">{{ group.label }}</span>
        <span class="tabular-nums text-[10px] text-muted">{{ group.presets.length }}</span>
      </button>

      <div v-if="isCategoryExpanded(group.id)" class="pb-1.5">
        <button
          v-for="preset in group.presets"
          :key="preset.id"
          type="button"
          :data-frame-preset="preset.id"
          class="flex min-h-7 w-full items-center gap-2 px-7 py-1 text-left text-[11px] text-surface hover:bg-hover"
          @click="createFrame(preset)"
        >
          <span class="min-w-0 flex-1 truncate">{{ preset.name }}</span>
          <span class="shrink-0 tabular-nums text-muted">
            {{ preset.width }} × {{ preset.height }}
          </span>
        </button>
      </div>
    </section>
  </section>

  <AppDialogRoot v-model:open="customOpen" size="sm">
    <AppDialogHeader
      heading="Custom frame"
      description="Create a frame with the exact size you need."
      close-label="Close"
    />
    <AppDialogBody>
      <div class="grid gap-3">
        <label class="grid gap-1 text-xs text-muted">
          Name
          <input
            v-model="customName"
            class="h-8 rounded border border-border bg-input px-2 text-sm text-surface outline-none focus:border-accent"
            data-test-id="custom-frame-name"
          />
        </label>
        <div class="grid grid-cols-2 gap-2">
          <label class="grid gap-1 text-xs text-muted">
            Width
            <input
              v-model.number="customWidth"
              type="number"
              min="1"
              max="10000"
              class="h-8 rounded border border-border bg-input px-2 text-sm text-surface outline-none focus:border-accent"
              data-test-id="custom-frame-width"
            />
          </label>
          <label class="grid gap-1 text-xs text-muted">
            Height
            <input
              v-model.number="customHeight"
              type="number"
              min="1"
              max="10000"
              class="h-8 rounded border border-border bg-input px-2 text-sm text-surface outline-none focus:border-accent"
              data-test-id="custom-frame-height"
            />
          </label>
        </div>
      </div>
    </AppDialogBody>
    <AppDialogFooter>
      <button
        type="button"
        class="rounded px-3 py-1.5 text-xs text-muted hover:bg-hover"
        @click="customOpen = false"
      >
        Cancel
      </button>
      <button
        type="button"
        data-test-id="custom-frame-create"
        class="rounded bg-accent px-3 py-1.5 text-xs font-medium text-inverted hover:opacity-90"
        @click="createCustomFrame"
      >
        Create frame
      </button>
    </AppDialogFooter>
  </AppDialogRoot>
</template>
