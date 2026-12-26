<script setup lang="ts">
import { useEventListener } from '@vueuse/core'
import {
  ContextMenuPortal,
  ContextMenuRoot,
  ContextMenuTrigger,
  PopoverContent,
  PopoverPortal,
  PopoverRoot
} from 'reka-ui'
import { computed, onUnmounted, ref, watch, type Component } from 'vue'
import IconLucidePanelBottom from '~icons/lucide/panel-bottom'
import IconLucidePanelLeft from '~icons/lucide/panel-left'
import IconLucidePanelRight from '~icons/lucide/panel-right'
import IconLucidePanelTop from '~icons/lucide/panel-top'

import { colorToFill } from '@open-pencil/core/color'
import {
  AUTO_LAYOUT_PADDING_EDITOR_OFFSET_X,
  AUTO_LAYOUT_PADDING_EDITOR_OFFSET_Y
} from '@open-pencil/core/constants'
import {
  resolveScreenDefaultFrame,
  type SceneNode,
  type ScreenInteraction,
  type Vector
} from '@open-pencil/scene-graph'
import {
  toolCursor,
  useCanvas,
  useCanvasDrop,
  useCanvasInput,
  useCanvasVirtualReference,
  useTextEdit
} from '@open-pencil/vue'

import { useCollabInjected } from '@/app/collab/use'
import { useEditorStore } from '@/app/editor/active-store'
import { useCanvasCollaborationAwareness } from '@/app/editor/canvas/collaboration-awareness'
import { createCanvasContextSelection } from '@/app/editor/canvas/context-selection'
import { visibleInteractionWires } from '@/app/editor/interactions/wires'
import { appRuntimeConfig } from '@/app/runtime/config'
import PreparationOverlay from '@/components/preparation/canvas/Overlay.vue'

import CanvasMenu from './canvas/CanvasMenu.vue'
import CanvasLabelEditor from './canvas/labels/CanvasLabelEditor.vue'
import { canvasLabelPresentation } from './canvas/labels/presentation'
import NumberField from './inputs/NumberField.vue'

const { paneId } = defineProps<{
  paneId?: string
}>()

const store = useEditorStore()
const collab = useCollabInjected()
const sceneCanvasRef = ref<HTMLCanvasElement | null>(null)
const canvasRef = ref<HTMLCanvasElement | null>(null)
const viewportSize = ref({ width: 0, height: 0 })

const isActivePane = computed(() => !paneId || store.activePaneId.value === paneId)

function activatePane() {
  if (paneId) store.setActivePane(paneId)
}

function updatePaneCursor(cx: number, cy: number) {
  if (isActivePane.value) updateCursor(cx, cy)
}

const getRenderState = paneId ? () => store.getPaneRenderState(paneId) : undefined
const onViewportResize = (width: number, height: number) => {
  viewportSize.value = { width, height }
  if (paneId) store.resizePane(paneId, width, height)
  if (isActivePane.value) store.setViewportSize(width, height)
}

function isVisibleInDocument(node: SceneNode): boolean {
  let current: SceneNode | undefined = node
  while (current) {
    if (!current.visible) return false
    current = current.parentId ? store.graph.getNode(current.parentId) : undefined
  }
  return true
}

function resolveInteractionWireTarget(
  interaction: ScreenInteraction,
  framesByScreen: Map<string, SceneNode>
): SceneNode | undefined {
  const action = interaction.action
  if (action.type === 'setComponentVariant') {
    return store.graph.getNode(action.targetVariantId)
  }
  if (
    action.type !== 'navigate' &&
    action.type !== 'openOverlay' &&
    action.type !== 'setScreenState'
  ) {
    return undefined
  }
  const targetScreen = store.graph.screenModel.screens.find(
    (screen) => screen.id === action.targetScreenId
  )
  const targetState =
    action.type === 'setScreenState'
      ? targetScreen?.states.find((state) => state.id === action.targetStateId)
      : undefined
  return (
    (targetState?.frameId ? store.graph.getNode(targetState.frameId) : undefined) ??
    framesByScreen.get(action.targetScreenId)
  )
}

function isInCurrentPage(node: SceneNode, currentPageId: string): boolean {
  let pageId = node.parentId ?? ''
  while (pageId && store.graph.getNode(pageId)?.type !== 'CANVAS') {
    pageId = store.graph.getNode(pageId)?.parentId ?? ''
  }
  return pageId === currentPageId
}

function getScreenInteractionWirePath(source: SceneNode, target: SceneNode): string {
  const { panX, panY, zoom } = store.state
  const sourceBounds = store.graph.getAbsoluteBounds(source.id)
  const targetPosition = store.graph.getAbsolutePosition(target.id)
  const startX = (sourceBounds.x + sourceBounds.width) * zoom + panX
  const startY = (sourceBounds.y + sourceBounds.height / 2) * zoom + panY
  const endX = targetPosition.x * zoom + panX
  const endY = (targetPosition.y + target.height / 2) * zoom + panY
  const bend = Math.max(28, Math.abs(endX - startX) * 0.35)
  return `M ${startX} ${startY} C ${startX + bend} ${startY}, ${endX - bend} ${endY}, ${endX} ${endY}`
}

function buildScreenInteractionWire(
  interaction: ScreenInteraction,
  framesByScreen: Map<string, SceneNode>,
  currentPageId: string
): { id: string; sourceNodeId: string; path: string } | undefined {
  const source = store.graph.getNode(interaction.sourceNodeId)
  const target = resolveInteractionWireTarget(interaction, framesByScreen)
  const isComponentVariantTarget =
    interaction.action.type === 'setComponentVariant' && target?.type === 'COMPONENT'
  const targetIsOnCurrentPage =
    target?.type === 'FRAME'
      ? target.parentId === currentPageId
      : Boolean(target && isComponentVariantTarget && isInCurrentPage(target, currentPageId))
  if (
    !source ||
    source.parentId === null ||
    !target ||
    !targetIsOnCurrentPage ||
    !isVisibleInDocument(source) ||
    !isVisibleInDocument(target) ||
    !isInCurrentPage(source, currentPageId)
  ) {
    return undefined
  }
  return {
    id: interaction.id,
    sourceNodeId: interaction.sourceNodeId,
    path: getScreenInteractionWirePath(source, target)
  }
}

const screenInteractionWires = computed(() => {
  void store.state.sceneVersion
  const { currentPageId } = store.state
  const currentPage = store.graph.getNode(currentPageId)
  if (!currentPage) return []
  const framesByScreen = new Map<string, SceneNode>()
  for (const screen of store.graph.screenModel.screens) {
    const frame = resolveScreenDefaultFrame(screen, store.graph, true)
    if (frame?.type === 'FRAME' && frame.parentId === currentPageId) {
      framesByScreen.set(screen.id, frame)
    }
  }
  const wires = store.graph.screenModel.interactions.flatMap((interaction) => {
    const wire = buildScreenInteractionWire(interaction, framesByScreen, currentPageId)
    return wire ? [wire] : []
  })
  return visibleInteractionWires(store.graph, wires, store.state.selectedIds)
})

function selectScreenInteractionSource(sourceNodeId: string): void {
  store.select([sourceNodeId])
}

const { updateCursor } = useCanvasCollaborationAwareness(store, collab)
const { selectAtContextPoint } = createCanvasContextSelection(canvasRef, store)

const shouldSuspendRender = () =>
  store.state.preparation !== null &&
  store.state.preparation.kind !== 'font-retry' &&
  store.state.preparation.phase !== 'preparing-render'

useCanvas(sceneCanvasRef, store, {
  layer: 'scene',
  sceneRenderer: appRuntimeConfig.sceneRenderer,
  onReady: store.markCanvasReady,
  shouldSuspendRender,
  showRulers: false,
  getRenderState,
  onViewportResize,
  onPresented: ({ sceneVersion }) =>
    store.preparationController.acknowledgePresentation(sceneVersion)
})
const { hitTestSectionTitle, hitTestComponentLabel, hitTestFrameTitle } = useCanvas(
  canvasRef,
  store,
  {
    layer: 'overlays',
    // The workspace canvas intentionally uses an Excalidraw/FigJam-style
    // surface. Keep ruler rendering and ruler-origin guide gestures disabled
    // for the editor shell, including the overlay pass.
    showRulers: false,
    shouldSuspendRender,
    getRenderState,
    onViewportResize
  }
)
const {
  cursorOverride,
  canvasLabelEdit,
  updateCanvasLabelEdit,
  commitCanvasLabelEdit,
  cancelCanvasLabelEdit,
  autoLayoutPaddingEdit,
  updateAutoLayoutPaddingEdit,
  commitAutoLayoutPaddingEdit,
  cancelAutoLayoutPaddingEdit,
  cleanupInteractions
} = useCanvasInput(
  canvasRef,
  store,
  hitTestSectionTitle,
  hitTestComponentLabel,
  hitTestFrameTitle,
  updatePaneCursor,
  activatePane,
  () => isActivePane.value
)

watch(isActivePane, (active) => {
  if (!active) cleanupInteractions()
})
onUnmounted(cleanupInteractions)

useTextEdit(canvasRef, store, { isEnabled: () => isActivePane.value })
const { isDraggingOver } = useCanvasDrop(canvasRef, store, activatePane)

type BrandDropToken = {
  name: string
  value: string
  category: 'color' | 'typography' | 'spacing' | 'other'
}

type BrandDropReference = {
  name: string
  kind: 'interface' | 'image' | 'link' | 'component' | 'file'
  url?: string
  dataUrl?: string
  content?: string
  mimeType?: string
}

const BRAND_TOKEN_CATEGORIES = ['color', 'typography', 'spacing', 'other'] as const
const BRAND_REFERENCE_KINDS = ['interface', 'image', 'link', 'component', 'file'] as const

const BRAND_TOKEN_MIME = 'application/x-open-pencil-theme-token'
const BRAND_REFERENCE_MIME = 'application/x-open-pencil-brand-reference'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isBrandDropToken(value: unknown): value is BrandDropToken {
  return (
    isRecord(value) &&
    typeof value.name === 'string' &&
    typeof value.value === 'string' &&
    BRAND_TOKEN_CATEGORIES.includes(value.category as BrandDropToken['category'])
  )
}

function isImageDataURL(value: string): boolean {
  return /^data:image\/(?:png|jpe?g|webp|gif|svg\+xml);/i.test(value)
}

function isBrandDropReference(value: unknown): value is BrandDropReference {
  if (!isRecord(value) || typeof value.name !== 'string') return false
  if (!BRAND_REFERENCE_KINDS.includes(value.kind as BrandDropReference['kind'])) return false
  if (value.url !== undefined && typeof value.url !== 'string') return false
  if (value.content !== undefined && typeof value.content !== 'string') return false
  if (value.mimeType !== undefined && typeof value.mimeType !== 'string') return false
  if (
    value.dataUrl !== undefined &&
    (typeof value.dataUrl !== 'string' || !isImageDataURL(value.dataUrl))
  )
    return false
  return true
}

function parseDropData<T>(
  event: DragEvent,
  mime: string,
  guard: (value: unknown) => value is T
): T | null {
  const raw = event.dataTransfer?.getData(mime)
  if (!raw) return null
  try {
    const value: unknown = JSON.parse(raw)
    return guard(value) ? value : null
  } catch {
    return null
  }
}

function dropPoint(event: DragEvent): Vector | null {
  const canvas = canvasRef.value
  if (!canvas) return null
  const rect = canvas.getBoundingClientRect()
  return store.screenToCanvas(event.clientX - rect.left, event.clientY - rect.top)
}

function selectedPaintTarget() {
  return [...store.state.selectedIds]
    .map((id) => store.graph.getNode(id))
    .find(
      (node) =>
        node &&
        (node.type === 'FRAME' ||
          node.type === 'SECTION' ||
          node.type === 'RECTANGLE' ||
          node.type === 'ELLIPSE')
    )
}

function isPaintTarget(node: SceneNode | undefined): boolean {
  return Boolean(
    node &&
    (node.type === 'FRAME' ||
      node.type === 'SECTION' ||
      node.type === 'RECTANGLE' ||
      node.type === 'ELLIPSE')
  )
}

function dropPaintTarget(point: Vector) {
  let node = store.graph.hitTestDeep(point.x, point.y, store.state.currentPageId)
  const visited = new Set<string>()
  while (node && !visited.has(node.id)) {
    visited.add(node.id)
    if (isPaintTarget(node)) return node
    node = node.parentId ? (store.graph.getNode(node.parentId) ?? null) : null
  }
  return selectedPaintTarget()
}

function dropTextTarget(point: Vector): string[] {
  const hit = store.graph.hitTestDeep(point.x, point.y, store.state.currentPageId)
  return hit?.type === 'TEXT' ? [hit.id] : selectedTextNodes()
}

function selectedTextNodes(): string[] {
  const ids: string[] = []
  const visit = (nodeId: string) => {
    const node = store.graph.getNode(nodeId)
    if (!node) return
    if (node.type === 'TEXT') ids.push(node.id)
    for (const childId of node.childIds) visit(childId)
  }
  for (const id of store.state.selectedIds) visit(id)
  return ids
}

function createDroppedText(text: string, x: number, y: number): void {
  const value = text.trim()
  if (!value) return
  const id = store.createShape('TEXT', x, y, Math.min(520, Math.max(180, value.length * 8)), 40)
  store.updateNodeWithUndo(id, { text: value, name: value.slice(0, 48) }, 'Drop brand text')
  store.select([id])
}

function applyDroppedToken(token: BrandDropToken, point: Vector, createText = true): void {
  const target = dropPaintTarget(point)
  if (token.category === 'color' && target) {
    store.updateNodeWithUndo(target.id, { fills: [colorToFill(token.value)] }, 'Apply brand color')
    store.select([target.id])
    return
  }
  if (token.category === 'typography') {
    const textIds = dropTextTarget(point)
    for (const id of textIds)
      store.updateNodeWithUndo(id, { fontFamily: token.value }, 'Apply brand font')
    if (textIds.length > 0) {
      store.select(textIds)
      return
    }
  }
  if (token.category === 'spacing' && target) {
    const spacing = Number.parseFloat(token.value)
    if (Number.isFinite(spacing)) {
      store.updateNodeWithUndo(
        target.id,
        {
          paddingTop: spacing,
          paddingRight: spacing,
          paddingBottom: spacing,
          paddingLeft: spacing
        },
        'Apply brand spacing'
      )
      store.select([target.id])
      return
    }
  }
  if (createText) createDroppedText(token.value, point.x, point.y)
}

async function placeDroppedReference(reference: BrandDropReference, point: Vector): Promise<void> {
  if (reference.kind === 'image' && reference.dataUrl && isImageDataURL(reference.dataUrl)) {
    try {
      const response = await fetch(reference.dataUrl)
      const blob = await response.blob()
      const file = new File([blob], reference.name, { type: reference.mimeType || blob.type })
      await store.placeFiles([file], point.x, point.y)
      return
    } catch (error) {
      // Fall through to a readable board label when the image is no longer available.
      console.warn('Could not place dropped brand image:', error)
    }
  }

  if (reference.kind === 'component') {
    const component = [...store.graph.nodes.values()].find(
      (node) => node.type === 'COMPONENT' && node.name === reference.name
    )
    if (component) {
      store.createInstanceFromComponent(component.id, point.x, point.y, store.state.currentPageId)
      store.requestRender()
      return
    }
  }

  const label = reference.url ? `${reference.name}\n${reference.url}` : reference.name
  createDroppedText(label, point.x, point.y)
}

function selectedDropPoint(): Vector | null {
  const node = selectedPaintTarget() ?? store.graph.getNode([...store.state.selectedIds][0] ?? '')
  return node ? store.graph.getAbsolutePosition(node.id) : null
}

function applyBrandTokenFromKeyboard(event: Event): void {
  if (!isActivePane.value) return
  const token = (event as CustomEvent<unknown>).detail
  if (!isBrandDropToken(token)) return
  const point = selectedDropPoint()
  if (point) applyDroppedToken(token, point, false)
}

function applyBrandReferenceFromKeyboard(event: Event): void {
  if (!isActivePane.value) return
  const reference = (event as CustomEvent<unknown>).detail
  if (!isBrandDropReference(reference)) return
  const point = selectedDropPoint()
  if (point) void placeDroppedReference(reference, point)
}

useEventListener(window, 'open-pencil-apply-brand-token', applyBrandTokenFromKeyboard)
useEventListener(window, 'open-pencil-apply-brand-reference', applyBrandReferenceFromKeyboard)

useEventListener(canvasRef, 'dragover', (event: DragEvent) => {
  if (
    !event.dataTransfer?.types.includes(BRAND_TOKEN_MIME) &&
    !event.dataTransfer?.types.includes(BRAND_REFERENCE_MIME)
  )
    return
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
})

useEventListener(canvasRef, 'drop', (event: DragEvent) => {
  const token = parseDropData(event, BRAND_TOKEN_MIME, isBrandDropToken)
  const reference = parseDropData(event, BRAND_REFERENCE_MIME, isBrandDropReference)
  if (!token && !reference) return
  event.preventDefault()
  activatePane()
  const point = dropPoint(event)
  if (!point) return
  if (token) applyDroppedToken(token, point)
  if (reference) void placeDroppedReference(reference, point)
})

const paddingSideIcons = {
  top: IconLucidePanelTop,
  right: IconLucidePanelRight,
  bottom: IconLucidePanelBottom,
  left: IconLucidePanelLeft
} satisfies Record<'top' | 'right' | 'bottom' | 'left', Component>

const canvasLabelEditNode = computed(() => {
  const edit = canvasLabelEdit.value
  return edit ? store.graph.getNode(edit.nodeId) : null
})
const canvasLabelEditAnchor = computed(() => {
  const node = canvasLabelEditNode.value
  if (!node) return null
  const abs = store.graph.getAbsolutePosition(node.id)
  return { x: abs.x, y: abs.y }
})
const canvasLabelEditReference = useCanvasVirtualReference(canvasRef, store, canvasLabelEditAnchor)
const canvasLabelEditPresentation = computed(() =>
  canvasLabelPresentation(store, canvasLabelEditNode.value ?? null)
)

const paddingEditorAnchor = computed(() => {
  const edit = autoLayoutPaddingEdit.value
  if (!edit) return null
  const node = store.graph.getNode(edit.nodeId)
  if (!node) return null
  const abs = store.graph.getAbsolutePosition(node.id)
  if (edit.side === 'top') return { x: abs.x + node.width / 2, y: abs.y + node.paddingTop / 2 }
  if (edit.side === 'bottom') {
    return { x: abs.x + node.width / 2, y: abs.y + node.height - node.paddingBottom / 2 }
  }
  if (edit.side === 'left') return { x: abs.x + node.paddingLeft / 2, y: abs.y + node.height / 2 }
  return { x: abs.x + node.width - node.paddingRight / 2, y: abs.y + node.height / 2 }
})
const paddingEditorReference = useCanvasVirtualReference(canvasRef, store, paddingEditorAnchor)
const paddingEditorIcon = computed(() => {
  const edit = autoLayoutPaddingEdit.value
  return edit ? paddingSideIcons[edit.side] : IconLucidePanelTop
})

const cursor = computed(() => toolCursor(store.state.activeTool, cursorOverride.value))
</script>

<template>
  <ContextMenuRoot :modal="false">
    <ContextMenuTrigger as-child @contextmenu.capture="selectAtContextPoint">
      <div
        data-test-id="canvas-area"
        :data-pane-id="paneId"
        :data-active-pane="isActivePane ? 'true' : 'false'"
        class="canvas-area relative min-h-0 min-w-0 flex-1 overflow-hidden bg-[#181818]"
        @pointerdown.capture="activatePane"
        @focusin.capture="activatePane"
        @wheel.capture="activatePane"
        @dragenter.capture="activatePane"
      >
        <canvas
          ref="sceneCanvasRef"
          :data-pane-id="paneId"
          data-test-id="scene-canvas-element"
          aria-hidden="true"
          class="pointer-events-none absolute inset-0 size-full outline-none"
        />
        <canvas
          ref="canvasRef"
          :data-pane-id="paneId"
          data-test-id="canvas-element"
          tabindex="-1"
          :style="{ cursor }"
          class="absolute inset-0 block size-full touch-none outline-none"
        />
        <svg
          v-if="screenInteractionWires.length > 0 && viewportSize.width > 0"
          class="absolute inset-0 z-30 size-full overflow-visible"
          :viewBox="`0 0 ${viewportSize.width} ${viewportSize.height}`"
          aria-hidden="true"
          data-test-id="screen-interaction-wires"
        >
          <defs>
            <marker
              id="screen-interaction-arrow"
              markerWidth="8"
              markerHeight="8"
              refX="7"
              refY="4"
              orient="auto"
              markerUnits="strokeWidth"
            >
              <path d="M 0 0 L 8 4 L 0 8 z" fill="var(--color-accent)" />
            </marker>
          </defs>
          <path
            v-for="wire in screenInteractionWires"
            :key="`${wire.id}-hit`"
            :d="wire.path"
            fill="none"
            stroke="transparent"
            stroke-width="14"
            pointer-events="stroke"
            :data-interaction-hit-target="wire.id"
            @click.stop="selectScreenInteractionSource(wire.sourceNodeId)"
          />
          <path
            v-for="wire in screenInteractionWires"
            :key="wire.id"
            :d="wire.path"
            fill="none"
            stroke="var(--color-accent)"
            :stroke-width="store.state.selectedIds.has(wire.sourceNodeId) ? 3 : 2"
            stroke-dasharray="5 4"
            marker-end="url(#screen-interaction-arrow)"
            :data-interaction-id="wire.id"
            :data-selected="store.state.selectedIds.has(wire.sourceNodeId)"
            pointer-events="none"
          />
        </svg>
        <Transition
          enter-active-class="transition-opacity duration-150"
          enter-from-class="opacity-0"
          leave-active-class="transition-opacity duration-150"
          leave-to-class="opacity-0"
        >
          <div
            v-if="isDraggingOver"
            class="pointer-events-none absolute inset-0 z-40 border-2 border-dashed border-accent/60 bg-accent/5"
          />
        </Transition>
        <CanvasLabelEditor
          :edit="canvasLabelEdit"
          :presentation="canvasLabelEditPresentation"
          :reference="canvasLabelEditReference"
          @update="updateCanvasLabelEdit"
          @commit="commitCanvasLabelEdit"
          @cancel="cancelCanvasLabelEdit"
        />
        <PopoverRoot :open="!!autoLayoutPaddingEdit">
          <PopoverPortal>
            <PopoverContent
              v-if="autoLayoutPaddingEdit && paddingEditorReference"
              :reference="paddingEditorReference"
              side="top"
              align="center"
              :side-offset="AUTO_LAYOUT_PADDING_EDITOR_OFFSET_Y"
              :align-offset="AUTO_LAYOUT_PADDING_EDITOR_OFFSET_X"
              :collision-padding="8"
              class="z-50 w-20 rounded-md bg-panel p-1 shadow-lg"
              data-test-id="auto-layout-padding-editor"
              @keydown.escape.prevent="cancelAutoLayoutPaddingEdit"
              @open-auto-focus.prevent
            >
              <NumberField
                :model-value="autoLayoutPaddingEdit.value"
                :min="0"
                :step="1"
                data-test-id="auto-layout-padding-input"
                @update:model-value="updateAutoLayoutPaddingEdit"
                @commit="(value: number) => commitAutoLayoutPaddingEdit(value)"
                @editing-change="
                  (editing: boolean) =>
                    !editing &&
                    autoLayoutPaddingEdit &&
                    commitAutoLayoutPaddingEdit(autoLayoutPaddingEdit.value)
                "
              >
                <template #icon>
                  <component :is="paddingEditorIcon" class="size-3.5" />
                </template>
              </NumberField>
            </PopoverContent>
          </PopoverPortal>
        </PopoverRoot>
        <PreparationOverlay
          v-if="store.state.preparation && store.state.preparation.kind !== 'font-retry'"
          :preparation="store.state.preparation"
        />
      </div>
    </ContextMenuTrigger>

    <ContextMenuPortal>
      <CanvasMenu />
    </ContextMenuPortal>
  </ContextMenuRoot>
</template>
