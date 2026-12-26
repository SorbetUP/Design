<script setup lang="ts">
import { computed } from 'vue'

import { useEditorStore } from '@/app/editor/active-store'
import BranchPanel from '@/components/editor/BranchPanel.vue'
import BrandPanel from '@/components/editor/BrandPanel.vue'

const { kind } = defineProps<{
  kind: 'brand' | 'branch'
}>()

const store = useEditorStore()
const page = computed(() => store.graph.getNode(store.state.currentPageId))
const componentCount = computed(
  () => [...store.graph.getAllNodes()].filter((node) => node.type === 'COMPONENT').length
)

const copy = {
  brand: {
    title: 'Brand',
    description: 'OpenPencil variables, styles and reusable components for this document.',
    rows: ['Color variables', 'Typography styles', `${componentCount.value} components`]
  },
  branch: {
    title: 'Branch',
    description: 'Parallel versions of the active document page.',
    rows: []
  }
} as const

const content = computed(() => copy[kind])
</script>

<template>
  <BrandPanel v-if="kind === 'brand'" />
  <BranchPanel v-else-if="kind === 'branch'" />
  <section
    v-else
    class="motion-panel-enter flex min-h-0 flex-1 flex-col overflow-auto p-4"
    :aria-label="content.title"
  >
    <div class="mb-4">
      <h2 class="text-sm font-medium text-surface">{{ content.title }}</h2>
      <p class="mt-1 text-xs leading-relaxed text-muted">{{ content.description }}</p>
    </div>

    <dl class="space-y-3 text-xs">
      <div>
        <dt class="text-muted">Document</dt>
        <dd class="mt-1 truncate text-surface">{{ page?.name ?? 'OpenPencil document' }}</dd>
      </div>
      <div
        v-for="row in content.rows"
        :key="row"
        class="rounded-md border border-border px-3 py-2 text-surface"
      >
        {{ row }}
      </div>
    </dl>
  </section>
</template>
