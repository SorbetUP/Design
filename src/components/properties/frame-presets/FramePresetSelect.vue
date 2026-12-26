<script setup lang="ts">
import { computed } from 'vue'

import { useI18n, useSelectionState } from '@open-pencil/vue'

import { useEditorStore } from '@/app/editor/active-store'
import {
  findFrameResizePreset,
  FRAME_RESIZE_PRESET_CATEGORIES,
  FRAME_RESIZE_PRESETS,
  INTERFACE_BOARD_PRESETS
} from '@/app/editor/frame-presets'
import PanelSection from '@/components/ui/panel/PanelSection.vue'
import AppCombobox, { type AppComboboxOption } from '@/components/ui/select/AppCombobox.vue'

const store = useEditorStore()
const { selectedNode } = useSelectionState()
const { panels } = useI18n()

const selectedPreset = computed(() => {
  const node = selectedNode.value
  return node ? findFrameResizePreset(node.width, node.height, node.name) : undefined
})
const selectedPresetId = computed({
  get: () => selectedPreset.value?.id ?? 'custom',
  set: (id: string) => {
    const node = selectedNode.value
    const preset = FRAME_RESIZE_PRESETS.find((candidate) => candidate.id === id)
    if (node?.type === 'FRAME' && preset) store.resizeFrameToPreset(node.id, preset)
  }
})
const presetOptions = computed<AppComboboxOption[]>(() => [
  ...INTERFACE_BOARD_PRESETS.map((preset) => ({
    value: preset.id,
    label: preset.name,
    meta: `${preset.width} × ${preset.height}`,
    group: 'Interface'
  })),
  ...FRAME_RESIZE_PRESET_CATEGORIES.flatMap((category) =>
    category.presets.map((preset) => ({
      value: preset.id,
      label: preset.name,
      meta: `${preset.width} × ${preset.height}`,
      group: panels.value[category.labelKey]
    }))
  )
])
const displayValue = computed(() => selectedPreset.value?.name ?? panels.value.framePresetCustom)
</script>

<template>
  <PanelSection :label="panels.frame">
    <AppCombobox
      v-model="selectedPresetId"
      :options="presetOptions"
      :label="panels.framePreset"
      search-placeholder="Search frames"
      empty-label="No frame preset matches"
      data-property="frame-preset"
    >
      <template #value>{{ displayValue }}</template>
    </AppCombobox>
  </PanelSection>
</template>
