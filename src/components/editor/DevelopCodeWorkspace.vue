<script setup lang="ts">
import CodePanel from '@/components/CodePanel.vue'
import Tip from '@/components/ui/overlay/Tip.vue'

const activeTab = defineModel<'jsx' | 'terminal'>('activeTab', { required: true })
const emit = defineEmits<{ collapse: [] }>()

function selectTab(tab: 'jsx' | 'terminal'): void {
  if (activeTab.value === tab) {
    emit('collapse')
    return
  }

  activeTab.value = tab
}
</script>

<template>
  <section class="flex min-h-0 min-w-0 flex-1 flex-col" data-test-id="develop-code-workspace">
    <header class="flex h-10 shrink-0 items-center justify-between border-b border-border px-2">
      <div class="flex h-full items-center gap-1" role="tablist" aria-label="Panneau Develop">
        <Tip label="Design JSX" side="right">
          <Tip as-child label="Design JSX">
            <button
              id="develop-jsx-tab"
              type="button"
              role="tab"
              data-test-id="develop-jsx-tab"
              aria-label="Design JSX"
              :aria-selected="activeTab === 'jsx'"
              aria-controls="develop-jsx-panel"
              :class="[
                'inline-flex h-8 items-center gap-2 rounded-md px-2.5 text-xs transition-colors',
                activeTab === 'jsx'
                  ? 'bg-hover text-surface'
                  : 'text-muted hover:bg-hover/70 hover:text-surface'
              ]"
              @click="selectTab('jsx')"
            >
              <img src="/pwa-192.png" alt="" class="size-5 rounded-full object-cover" />
              <span>Design JSX</span>
            </button>
          </Tip>
        </Tip>
        <button
          id="develop-terminal-tab"
          type="button"
          role="tab"
          data-test-id="develop-terminal-tab"
          :aria-selected="activeTab === 'terminal'"
          aria-controls="develop-terminal-panel"
          :class="[
            'inline-flex h-8 items-center gap-2 rounded-md px-2.5 text-xs transition-colors',
            activeTab === 'terminal'
              ? 'bg-hover font-medium text-surface'
              : 'text-muted hover:bg-hover/70 hover:text-surface'
          ]"
          @click="selectTab('terminal')"
        >
          <img src="/pwa-192.png" alt="" class="size-5 rounded-full object-cover" />
          <span>Terminal</span>
        </button>
      </div>
    </header>
    <div
      id="develop-jsx-panel"
      role="tabpanel"
      aria-labelledby="develop-jsx-tab"
      :hidden="activeTab !== 'jsx'"
      class="min-h-0 min-w-0 flex-1 overflow-hidden"
    >
      <CodePanel hide-toolbar />
    </div>
    <div
      id="develop-terminal-slot"
      v-show="activeTab === 'terminal'"
      role="tabpanel"
      aria-labelledby="develop-terminal-tab"
      data-test-id="develop-terminal-panel"
      class="flex min-h-0 min-w-0 flex-1 overflow-hidden"
    />
  </section>
</template>
