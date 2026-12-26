<script setup lang="ts">
import { TabsContent, TabsList, TabsRoot, TabsTrigger } from 'reka-ui'
import { computed, ref } from 'vue'

import { useEditorStore } from '@/app/editor/active-store'
import Tip from '@/components/ui/overlay/Tip.vue'

import ChatPanel from './ChatPanel.vue'
import DesignPanel from './DesignPanel.vue'
import ZoomDropdown from './editor/ZoomDropdown.vue'

const store = useEditorStore()
const emit = defineEmits<{ collapse: []; expand: [] }>()
const { codeMode = false } = defineProps<{
  codeMode?: boolean
}>()
type PropertiesTab = 'design' | 'ai'

const contentCollapsed = ref(false)
const activeTab = computed<PropertiesTab>({
  get: () => (store.state.activePropertiesPanel === 'ai' ? 'ai' : 'design'),
  set: (value) => {
    store.state.activePropertiesPanel = value
  }
})

function handleTabPointerDown(value: PropertiesTab, event: PointerEvent) {
  if (event.button !== 0) return

  if (activeTab.value === value) {
    contentCollapsed.value = !contentCollapsed.value
    if (contentCollapsed.value) emit('collapse')
    else emit('expand')
    return
  }

  contentCollapsed.value = false
  emit('expand')
}

function handleTabKeydown(value: PropertiesTab, event: KeyboardEvent) {
  if (event.key !== 'Enter' && event.key !== ' ') return
  if (activeTab.value !== value) {
    contentCollapsed.value = false
    return
  }

  contentCollapsed.value = !contentCollapsed.value
  if (contentCollapsed.value) emit('collapse')
  else emit('expand')
  event.preventDefault()
  event.stopPropagation()
}
</script>

<template>
  <aside
    data-test-id="properties-panel"
    :class="[
      'motion-panel-enter flex min-w-0 flex-col overflow-hidden border-l border-border bg-panel',
      codeMode || !contentCollapsed ? 'flex-1' : 'flex-none'
    ]"
    style="contain: paint layout style"
  >
    <template v-if="codeMode">
      <div class="flex h-12 shrink-0 items-center gap-1 border-b border-border px-3">
        <Tip as-child label="Masquer le panneau Chat">
          <button
            type="button"
            class="flex items-center gap-1.5 rounded px-2.5 py-1.5 text-xs font-semibold text-surface transition-[background-color,color,transform] duration-150 hover:-translate-y-px hover:bg-hover active:scale-95"
            aria-label="Masquer le panneau Chat"
            aria-expanded="true"
            @click="emit('collapse')"
          >
            <icon-lucide-sparkles class="size-3.5" />
            Chat
          </button>
        </Tip>
      </div>
      <ChatPanel />
    </template>

    <TabsRoot
      v-else
      v-model="activeTab"
      data-test-id="properties-tabs"
      :class="['flex min-w-0 flex-col', contentCollapsed ? 'flex-none' : 'min-h-0 flex-1']"
      :data-content-collapsed="contentCollapsed"
    >
      <TabsList
        class="flex h-12 shrink-0 items-center justify-between border-b border-border px-3 motion-fade-up"
      >
        <div class="flex items-center gap-1">
          <TabsTrigger
            value="design"
            data-test-id="properties-tab-design"
            :aria-expanded="activeTab === 'design' ? !contentCollapsed : undefined"
            class="relative flex items-center gap-1.5 rounded px-2.5 py-1.5 text-xs text-muted transition-[background-color,color,transform] duration-200 ease-out hover:-translate-y-px hover:bg-hover hover:text-surface active:scale-95 data-[state=active]:font-semibold data-[state=active]:text-surface after:absolute after:inset-x-2 after:-bottom-[15px] after:h-0.5 after:scale-x-0 after:rounded-full after:bg-transparent after:transition-[background-color,transform] after:duration-200 data-[state=active]:after:scale-x-100 data-[state=active]:after:bg-accent"
            @pointerdown="handleTabPointerDown('design', $event)"
            @keydown.capture="handleTabKeydown('design', $event)"
          >
            <icon-lucide-panels-top-left class="size-3.5" />
            Design
          </TabsTrigger>
          <TabsTrigger
            value="ai"
            data-test-id="properties-tab-ai"
            :aria-expanded="activeTab === 'ai' ? !contentCollapsed : undefined"
            class="relative flex items-center gap-1.5 rounded px-2.5 py-1.5 text-xs text-muted transition-[background-color,color,transform] duration-200 ease-out hover:-translate-y-px hover:bg-hover hover:text-surface active:scale-95 data-[state=active]:font-semibold data-[state=active]:text-surface after:absolute after:inset-x-2 after:-bottom-[15px] after:h-0.5 after:scale-x-0 after:rounded-full after:bg-transparent after:transition-[background-color,transform] after:duration-200 data-[state=active]:after:scale-x-100 data-[state=active]:after:bg-accent"
            @pointerdown="handleTabPointerDown('ai', $event)"
            @keydown.capture="handleTabKeydown('ai', $event)"
          >
            <icon-lucide-sparkles class="size-3.5" />
            Chat
          </TabsTrigger>
        </div>
        <ZoomDropdown />
      </TabsList>

      <TabsContent
        value="design"
        class="flex min-h-0 flex-1 flex-col"
        :force-mount="true"
        :hidden="contentCollapsed || activeTab !== 'design'"
      >
        <DesignPanel />
      </TabsContent>

      <TabsContent
        value="ai"
        class="flex min-h-0 flex-1 flex-col"
        :force-mount="true"
        :hidden="contentCollapsed || activeTab !== 'ai'"
      >
        <ChatPanel />
      </TabsContent>
    </TabsRoot>
  </aside>
</template>
