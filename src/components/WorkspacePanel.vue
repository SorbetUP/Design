<script setup lang="ts">
import { computed } from 'vue'

import { useEditorStore } from '@/app/editor/active-store'
import { getBoardRoots, resolveBoardScope } from '@/app/editor/boards/scope'

const store = useEditorStore()

const page = computed(() => store.graph.getNode(store.state.currentPageId))
const boardInfo = computed(() => {
  void store.state.sceneVersion
  const roots = getBoardRoots(store.graph, store.state.currentPageId)
  const scope = resolveBoardScope(store.graph, {
    pageId: store.state.currentPageId,
    selectedIds: store.state.selectedIds
  })
  return {
    roots,
    scope,
    selectedNames: [...scope.boardIds]
      .map((id) => store.graph.getNode(id)?.name)
      .filter((name): name is string => name !== undefined)
  }
})
</script>

<template>
  <section class="flex min-h-0 flex-1 flex-col overflow-auto p-4">
    <div class="mb-4">
      <h2 class="text-sm font-medium text-surface">OpenPencil Workspace</h2>
      <p class="mt-1 text-xs leading-relaxed text-muted">
        Top-level frames define your interfaces. Freeform page content remains editable but is
        excluded from AI and code scopes.
      </p>
    </div>

    <dl class="space-y-3 text-xs">
      <div>
        <dt class="text-muted">Page</dt>
        <dd class="mt-1 text-surface">{{ page?.name ?? 'Unknown page' }}</dd>
      </div>
      <div>
        <dt class="text-muted">Interface frames</dt>
        <dd class="mt-1 text-surface">{{ boardInfo.roots.length }}</dd>
      </div>
      <div>
        <dt class="text-muted">Active AI/code scope</dt>
        <dd v-if="boardInfo.selectedNames.length > 0" class="mt-1 text-surface">
          {{ boardInfo.selectedNames.join(', ') }}
        </dd>
        <dd v-else class="mt-1 text-muted">No frame selected</dd>
      </div>
      <div>
        <dt class="text-muted">Nodes in scope</dt>
        <dd class="mt-1 text-surface">{{ boardInfo.scope.nodeIds.size }}</dd>
      </div>
      <div>
        <dt class="text-muted">Freeform nodes excluded</dt>
        <dd class="mt-1 text-surface">{{ boardInfo.scope.freeformNodeIds.size }}</dd>
      </div>
    </dl>
  </section>
</template>
