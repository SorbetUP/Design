<script setup lang="ts">
import { computed } from 'vue'

import { useI18n } from '@open-pencil/vue'

import SegmentedControl from '@/components/ui/select/SegmentedControl.vue'

import AssetsPanel from './assets-panel/AssetsPanel.vue'
import CodePanel from './CodePanel.vue'
import LayerTree from './LayerTree/LayerTree.vue'

const { panels } = useI18n()
const { activePanel = 'file', codeMode = false } = defineProps<{
  activePanel?: 'file' | 'assets'
  codeMode?: boolean
}>()
const emit = defineEmits<{
  'update:activePanel': [value: 'file' | 'assets']
}>()
const panelModel = computed({
  get: () => activePanel,
  set: (value: string) => {
    if (value === 'file' || value === 'assets') emit('update:activePanel', value)
  }
})
const panelOptions = computed(() => [
  { value: 'file', label: panels.value.layers },
  { value: 'assets', label: 'Components' }
])
const panelTabsUI = { root: 'w-full' }
</script>

<template>
  <aside
    data-test-id="layers-panel"
    class="motion-panel-enter flex min-w-0 flex-1 flex-col overflow-hidden border-r border-border bg-panel"
    style="contain: paint layout style"
  >
    <div class="shrink-0 border-b border-border px-2 py-1.5">
      <SegmentedControl
        v-model="panelModel"
        :options="panelOptions"
        :label="panels.layers"
        :ui="panelTabsUI"
      >
        <template #option="{ option }">
          <span
            :data-test-id="
              option.value === 'file' ? 'left-panel-layers-tab' : 'left-panel-assets-tab'
            "
            class="truncate"
          >
            {{ option.label }}
          </span>
        </template>
      </SegmentedControl>
    </div>
    <AssetsPanel v-if="activePanel === 'assets'" />
    <CodePanel v-else-if="codeMode" />
    <div v-else class="min-h-0 flex-1 overflow-auto">
      <LayerTree data-test-id="layers-tree" />
    </div>
  </aside>
</template>
