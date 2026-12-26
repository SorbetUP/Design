<script setup lang="ts">
import { computed } from 'vue'

import type { WorkspaceMode } from '@/app/editor/session/types'

const { modelValue, inline = false } = defineProps<{
  modelValue: WorkspaceMode
  inline?: boolean
}>()

const emit = defineEmits<{
  'update:modelValue': [value: WorkspaceMode]
}>()

const modes: readonly { id: WorkspaceMode; label: string }[] = [
  { id: 'design', label: 'Design' },
  { id: 'develop', label: 'Develop' }
]

const activeModeIndex = computed(() =>
  Math.max(
    0,
    modes.findIndex((mode) => mode.id === modelValue)
  )
)
const indicatorStyle = computed(() => ({
  width: `${100 / modes.length}%`,
  transform: `translateX(${activeModeIndex.value * 100}%)`
}))
</script>

<template>
  <nav
    data-test-id="workspace-mode-toggle"
    aria-label="Workspace mode"
    :class="[
      inline
        ? 'relative z-20 flex items-center gap-0.5'
        : 'absolute top-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-0.5 rounded-lg border border-border bg-panel/95 p-1 shadow-lg backdrop-blur transition-[box-shadow,transform] duration-200 hover:-translate-y-px hover:shadow-xl'
    ]"
  >
    <div
      v-if="inline"
      aria-hidden="true"
      class="pointer-events-none absolute -top-1 left-0 h-0.5 bg-surface transition-transform duration-200 ease-in-out"
      :style="indicatorStyle"
    />
    <button
      v-for="mode in modes"
      :key="mode.id"
      type="button"
      :data-test-id="`workspace-mode-${mode.id}`"
      :aria-pressed="modelValue === mode.id"
      :class="[
        'relative whitespace-nowrap px-4 py-2 text-sm font-normal transition-colors',
        inline
          ? modelValue === mode.id
            ? 'text-surface'
            : 'text-muted hover:text-surface'
          : modelValue === mode.id
            ? 'text-surface after:absolute after:-top-1 after:left-0 after:h-0.5 after:w-full after:origin-left after:scale-x-100 after:bg-surface after:transition-transform after:duration-200'
            : 'text-muted after:absolute after:-top-1 after:left-0 after:h-0.5 after:w-full after:origin-left after:scale-x-0 after:bg-surface after:transition-transform after:duration-200 hover:text-surface'
      ]"
      @click="emit('update:modelValue', mode.id)"
    >
      {{ mode.label }}
    </button>
  </nav>
</template>
