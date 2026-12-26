<script setup lang="ts">
import { SplitterGroup, SplitterPanel, SplitterResizeHandle } from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

import { useViewportKind } from '@open-pencil/vue'

import { useEditorStore } from '@/app/editor/active-store'
import { resolvePreferredBoardId } from '@/app/editor/boards/scope'
import { appRuntimeConfig } from '@/app/runtime/config'
import { loadEditorLayout, saveEditorLayout } from '@/app/shell/layout-storage'
import { activeTab } from '@/app/tabs'
import CanvasSplitRoot from '@/components/canvas/CanvasSplitRoot.vue'
import BranchPanel from '@/components/editor/BranchPanel.vue'
import DevelopCodeWorkspace from '@/components/editor/DevelopCodeWorkspace.vue'
import EditorPanelLauncher, {
  type EditorPanelId
} from '@/components/editor/EditorPanelLauncher.vue'
import ImagesPanel from '@/components/editor/ImagesPanel.vue'
import WorkspacePreview from '@/components/editor/PreviewWorkspace.vue'
import WorkspaceResourcePanel from '@/components/editor/WorkspaceResourcePanel.vue'
import EditorCanvas from '@/components/EditorCanvas.vue'
import LayersPanel from '@/components/LayersPanel.vue'
import MobileDrawer from '@/components/MobileDrawer.vue'
import MobileHud from '@/components/MobileHud/MobileHud.vue'
import PagesPanel from '@/components/PagesPanel.vue'
import PropertiesPanel from '@/components/PropertiesPanel.vue'
import Toolbar from '@/components/Toolbar/Toolbar.vue'
import Tip from '@/components/ui/overlay/Tip.vue'
import splitterTheme from '@/theme/splitter'

const showChrome = appRuntimeConfig.showChrome
const store = useEditorStore()
const route = useRoute()
const { isMobile } = useViewportKind()
const initialEditorLayout = loadEditorLayout()
const horizontalSplitterStyles = tv(splitterTheme)({ direction: 'horizontal' })
const verticalSplitterStyles = tv(splitterTheme)({ direction: 'vertical' })
type SplitterPanelAPI = {
  collapse: () => void
  expand: () => void
  resize: (size: number) => void
}
const leftPanel = ref<'file' | 'assets'>('file')
const leftRailSelection = ref<EditorPanelId | null>(null)
const leftPanelRef = ref<SplitterPanelAPI | null>(null)
const rightPanelVisible = ref(true)
const developCodeVisible = ref(false)
const activeDevelopTab = ref<'jsx' | 'terminal'>('jsx')

const workspaceMode = computed({
  get: () => store.state.workspaceMode,
  set: (mode) => {
    store.state.workspaceMode = mode
    if (mode === 'design') store.state.activePropertiesPanel = 'design'
  }
})

const activeLeftRail = computed(() => leftRailSelection.value)

function selectLeftRail(id: EditorPanelId): void {
  if (leftRailSelection.value === id) {
    leftRailSelection.value = null
    return
  }

  leftRailSelection.value = id
  leftPanelRef.value?.expand()
}

function toggleDevelopCode(): void {
  developCodeVisible.value = !developCodeVisible.value
}

function openDevelopTab(tab: 'jsx' | 'terminal'): void {
  activeDevelopTab.value = tab
  if (!developCodeVisible.value) toggleDevelopCode()
}

function openPropertiesPanel(panel: 'design' | 'ai'): void {
  store.state.activePropertiesPanel = panel
  rightPanelVisible.value = true
}

function handleEditorLayout(layout: number[]) {
  saveEditorLayout(layout)
}

watch(
  workspaceMode,
  (mode) => {
    if (mode !== 'develop') return
    if (store.state.selectedIds.size === 0) {
      const boardId = resolvePreferredBoardId(store.graph, store.state.currentPageId, [])
      if (boardId) store.select([boardId])
    }
  },
  { immediate: true }
)
</script>

<template>
  <div
    v-if="!isMobile && showChrome && workspaceMode === 'design'"
    class="flex min-w-0 flex-1 overflow-hidden bg-[#181818]"
  >
    <EditorPanelLauncher
      v-if="leftRailSelection"
      :active="activeLeftRail"
      :floating="false"
      @select="selectLeftRail"
    />
    <SplitterGroup
      :key="`${activeTab?.id}-${leftRailSelection ? 'with-left-panel' : 'canvas-only'}`"
      direction="horizontal"
      class="min-w-0 flex-1 overflow-hidden bg-[#181818]"
      @layout="handleEditorLayout"
    >
      <SplitterPanel
        v-if="leftRailSelection"
        ref="leftPanelRef"
        id="layers"
        :order="1"
        :default-size="initialEditorLayout[0]"
        :min-size="0"
        :max-size="32"
        collapsible
        :collapsed-size="0"
        class="group flex max-w-[320px]"
      >
        <Transition name="editor-panel">
          <WorkspaceResourcePanel
            v-if="leftRailSelection === 'brand'"
            :key="leftRailSelection"
            kind="brand"
          />
          <BranchPanel v-else-if="leftRailSelection === 'branches'" key="branches" />
          <PagesPanel v-else-if="leftRailSelection === 'pages'" key="pages" />
          <ImagesPanel v-else-if="leftRailSelection === 'images'" key="images" />
          <LayersPanel
            v-else-if="leftRailSelection === 'layers'"
            key="layers"
            v-model:active-panel="leftPanel"
            :code-mode="false"
          />
        </Transition>
      </SplitterPanel>
      <SplitterResizeHandle
        v-if="leftRailSelection"
        data-test-id="left-splitter-handle"
        :class="horizontalSplitterStyles.handle()"
      >
        <div :class="horizontalSplitterStyles.divider()" />
      </SplitterResizeHandle>
      <SplitterPanel
        id="canvas"
        :order="2"
        :default-size="
          leftRailSelection
            ? initialEditorLayout[1]
            : initialEditorLayout[0] + initialEditorLayout[1]
        "
        :min-size="30"
        class="flex"
      >
        <div class="relative flex min-w-0 flex-1 bg-[#181818]">
          <EditorPanelLauncher
            v-if="!leftRailSelection"
            :active="activeLeftRail"
            @select="selectLeftRail"
          />
          <CanvasSplitRoot />
          <Toolbar />
          <div
            v-if="!rightPanelVisible"
            class="absolute right-3 top-1/2 z-30 flex -translate-y-1/2 flex-col gap-2"
            data-test-id="properties-panel-launcher"
          >
            <Tip as-child v-if="workspaceMode === 'design'" label="Ouvrir Design">
              <button
                type="button"
                data-test-id="open-design-panel"
                class="grid size-9 place-items-center rounded-full border border-border bg-panel/95 text-muted shadow-lg backdrop-blur transition-[background-color,color,transform] hover:-translate-y-px hover:bg-hover hover:text-surface active:scale-95"
                aria-label="Ouvrir le panneau Design"
                @click="openPropertiesPanel('design')"
              >
                <icon-lucide-panels-top-left class="size-4" />
              </button>
            </Tip>
            <Tip as-child label="Ouvrir Chat">
              <button
                type="button"
                data-test-id="open-chat-panel"
                class="grid size-9 place-items-center rounded-full border border-border bg-panel/95 text-muted shadow-lg backdrop-blur transition-[background-color,color,transform] hover:-translate-y-px hover:bg-hover hover:text-surface active:scale-95"
                aria-label="Ouvrir le panneau Chat"
                @click="openPropertiesPanel('ai')"
              >
                <icon-lucide-sparkles class="size-4" />
              </button>
            </Tip>
          </div>
        </div>
      </SplitterPanel>
      <SplitterResizeHandle
        v-if="rightPanelVisible"
        data-test-id="right-splitter-handle"
        :class="horizontalSplitterStyles.handle()"
      >
        <div :class="horizontalSplitterStyles.divider()" />
      </SplitterResizeHandle>
      <SplitterPanel
        v-if="rightPanelVisible"
        id="properties"
        :order="3"
        :default-size="route.path.startsWith('/share/') ? 28 : initialEditorLayout[2]"
        :min-size="30"
        :max-size="36"
        collapsible
        :collapsed-size="0"
        class="group flex flex-col"
      >
        <PropertiesPanel
          :code-mode="false"
          @collapse="rightPanelVisible = false"
          @expand="rightPanelVisible = true"
        />
      </SplitterPanel>
    </SplitterGroup>
  </div>

  <div
    v-else-if="showChrome && workspaceMode === 'develop'"
    class="relative flex min-w-0 flex-1 overflow-hidden"
  >
    <SplitterGroup
      :direction="isMobile ? 'vertical' : 'horizontal'"
      class="min-w-0 flex-1 overflow-hidden bg-[#181818]"
      data-test-id="develop-workspace"
    >
      <SplitterPanel
        v-if="developCodeVisible"
        id="develop-code"
        :order="1"
        :default-size="isMobile ? 42 : 38"
        :min-size="isMobile ? 16 : 5"
        collapsible
        :collapsed-size="isMobile ? 16 : 5"
        class="relative flex min-h-0 min-w-0"
      >
        <DevelopCodeWorkspace v-model:active-tab="activeDevelopTab" @collapse="toggleDevelopCode" />
      </SplitterPanel>
      <SplitterResizeHandle
        v-if="developCodeVisible"
        data-test-id="develop-splitter-handle"
        :class="isMobile ? verticalSplitterStyles.handle() : horizontalSplitterStyles.handle()"
      >
        <div
          :class="isMobile ? verticalSplitterStyles.divider() : horizontalSplitterStyles.divider()"
        />
      </SplitterResizeHandle>
      <SplitterPanel
        id="develop-preview"
        :order="2"
        :default-size="isMobile ? 58 : 62"
        :min-size="30"
        class="flex min-h-0 min-w-0"
      >
        <WorkspacePreview
          external-terminal-panel
          :terminal-visible="activeDevelopTab === 'terminal'"
        />
      </SplitterPanel>
    </SplitterGroup>
    <div
      v-if="!developCodeVisible"
      class="absolute left-3 top-1/2 z-40 flex -translate-y-1/2 flex-col gap-2"
      data-test-id="develop-code-launcher"
      role="group"
      aria-label="Ouvrir code ou terminal"
    >
      <Tip label="Design JSX" side="right">
        <button
          type="button"
          data-test-id="develop-code-launcher-jsx"
          class="grid size-9 place-items-center rounded-full border border-border bg-panel text-muted shadow-lg transition-colors hover:bg-hover hover:text-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          aria-label="Ouvrir Design JSX"
          @click="openDevelopTab('jsx')"
        >
          <img src="/pwa-192.png" alt="" class="size-5 rounded-full object-cover" />
        </button>
      </Tip>
      <Tip label="Afficher le terminal" side="right">
        <button
          type="button"
          data-test-id="develop-code-launcher-terminal"
          class="grid size-9 place-items-center rounded-full border border-border bg-panel text-muted shadow-lg transition-colors hover:bg-hover hover:text-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          aria-label="Ouvrir l’onglet Terminal"
          :aria-pressed="activeDevelopTab === 'terminal'"
          @click="openDevelopTab('terminal')"
        >
          <icon-lucide-terminal class="size-4" />
        </button>
      </Tip>
    </div>
  </div>

  <div
    v-else-if="isMobile && showChrome && workspaceMode === 'design'"
    :key="'mobile-' + activeTab?.id"
    class="flex flex-1 overflow-hidden"
  >
    <div class="relative flex min-w-0 flex-1">
      <EditorCanvas />
      <MobileHud />
      <Toolbar />
    </div>
    <MobileDrawer />
  </div>

  <div v-else :key="'bare-' + activeTab?.id" class="flex flex-1 overflow-hidden">
    <div class="relative flex min-w-0 flex-1">
      <EditorCanvas />
    </div>
  </div>
</template>
