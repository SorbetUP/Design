<script setup lang="ts">
import { useEventListener, useFullscreen, useLocalStorage } from '@vueuse/core'
import copy from 'copy-to-clipboard'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import {
  APPLICATION_DOM_BRIDGE_MAX_MESSAGES_PER_SECOND,
  APPLICATION_DOM_BRIDGE_MAX_DIAGNOSTICS_PER_SECOND,
  APPLICATION_DOM_BRIDGE_PROTOCOL,
  APPLICATION_DOM_BRIDGE_VERSION,
  generateApplicationDOMBridgeSnippet,
  parseApplicationDOMBridgeMessage,
  type ApplicationDOMBridgeBinding,
  type ApplicationDOMBridgeDiagnosticCode
} from '@/app/code/application-dom-bridge'
import {
  applicationBridgeBindingsMatch,
  confirmManualApplicationBridgeCopy as createManualBridgeSnapshot,
  copyApplicationBridgeSnippet as copyBridgeSnippet,
  resolveApplicationScreenURL,
  type ApplicationBridgeBindingSnapshot,
  validateLocalApplicationURL
} from '@/app/code/application-runtime'
import { generateBoardHTMLArtifact, type BoardHTMLArtifact } from '@/app/code/board-artifact'
import { downloadBlob } from '@/app/document/io/browser'
import { useEditorStore } from '@/app/editor/active-store'
import { getBoardRoots, resolvePreferredBoardId } from '@/app/editor/boards/scope'
import PropertiesPanel from '@/components/PropertiesPanel.vue'
import AppAlert from '@/components/ui/feedback/AppAlert.vue'
import Tip from '@/components/ui/overlay/Tip.vue'

import PreviewLogsPanel, {
  type PreviewLogEntry,
  type PreviewLogLevel
} from './PreviewLogsPanel.vue'

type DeviceId =
  | 'laptop'
  | 'desktop'
  | 'tablet'
  | 'tablet-compact'
  | 'tablet-wide'
  | 'phone'
  | 'phone-compact'
type ZoomId = 'fit' | '50' | '75' | '100'
type PreviewFrame = {
  id: string
  name: string
  pageId: string
  pageName: string
}
type DevicePreset = {
  id: DeviceId
  label: string
  width: number
  height: number
  orientation: 'portrait' | 'landscape'
}

const DEVICE_PRESETS: readonly DevicePreset[] = [
  {
    id: 'laptop',
    label: 'Laptop · 1440 × 900',
    width: 1440,
    height: 900,
    orientation: 'landscape'
  },
  {
    id: 'desktop',
    label: 'Desktop · 1920 × 1080',
    width: 1920,
    height: 1080,
    orientation: 'landscape'
  },
  {
    id: 'tablet',
    label: 'Tablet · 1024 × 1366',
    width: 1024,
    height: 1366,
    orientation: 'portrait'
  },
  {
    id: 'tablet-compact',
    label: 'Tablet · 768 × 1024',
    width: 768,
    height: 1024,
    orientation: 'portrait'
  },
  {
    id: 'tablet-wide',
    label: 'Tablet · 1024 × 768',
    width: 1024,
    height: 768,
    orientation: 'landscape'
  },
  {
    id: 'phone',
    label: 'Phone · 390 × 844',
    width: 390,
    height: 844,
    orientation: 'portrait'
  },
  {
    id: 'phone-compact',
    label: 'Phone · 375 × 667',
    width: 375,
    height: 667,
    orientation: 'portrait'
  }
]
const ZOOM_OPTIONS: readonly { id: ZoomId; label: string }[] = [
  { id: 'fit', label: 'Fit' },
  { id: '50', label: '50%' },
  { id: '75', label: '75%' },
  { id: '100', label: '100%' }
]

const store = useEditorStore()
const {
  externalLogsLauncher = false,
  externalTerminalPanel = false,
  terminalVisible = false
} = defineProps<{
  externalLogsLauncher?: boolean
  externalTerminalPanel?: boolean
  terminalVisible?: boolean
}>()
const previewMode = ref<'prototype' | 'application'>('prototype')
const connectedApplicationURL = useLocalStorage('open-pencil:develop:application-url', '')
const applicationURLDraft = ref(connectedApplicationURL.value)
const applicationConnectionError = ref('')
const activeApplicationScreenId = ref<string | null>(null)
const activeApplicationRouteParams = ref<Record<string, string>>({})
const applicationLoadState = ref<'idle' | 'loading' | 'ready' | 'error'>('idle')
const showApplicationBridge = ref(false)
const applicationBridgeEnabled = ref(false)
const applicationBridgeState = ref<'disabled' | 'waiting' | 'ready' | 'error'>('disabled')
const applicationBridgeSelectedIds = ref<string[]>([])
const applicationBridgeParentOriginsDraft = ref('')
const applicationBridgeCopiedSnippet = ref('')
const applicationBridgeCopiedBindings = ref<ApplicationBridgeBindingSnapshot[]>([])
const applicationBridgeCopyError = ref('')
const applicationBridgeDiagnostics = ref<
  Array<{ designNodeId: string; code: ApplicationDOMBridgeDiagnosticCode }>
>([])
const applicationBridgeDiagnosticsTruncated = ref(false)
const artifact = ref<BoardHTMLArtifact | null>(null)
const loading = ref(false)
const error = ref('')
const refreshKey = ref(0)
const activeDevice = ref<DeviceId>('laptop')
const orientation = ref<'portrait' | 'landscape'>('landscape')
const zoom = ref<ZoomId>('fit')
const activeFrameId = ref<string | null>(null)
const showChat = ref(false)
const showLogs = ref(false)
const chatWidth = ref(320)
const logsWidth = ref(320)
const previewLogs = ref<PreviewLogEntry[]>([])
const terminalTeleportTarget = ref<HTMLElement | null>(null)
const stageRef = ref<HTMLElement | null>(null)
const {
  isSupported: canPresent,
  isFullscreen: presenting,
  toggle: togglePresentation
} = useFullscreen(stageRef)
const previewIframe = ref<HTMLIFrameElement | null>(null)
const stageSize = ref({ width: 0, height: 0 })
let resizeObserver: ResizeObserver | undefined
let refreshGeneration = 0
let disposed = false
let stopDockResize: (() => void) | undefined
let stopPointerMove: (() => void) | undefined
let stopPointerUp: (() => void) | undefined
let stopPreviewMessage: (() => void) | undefined
let applicationLoadTimeout: ReturnType<typeof setTimeout> | undefined
let applicationLoadController: AbortController | undefined
let applicationLoadGeneration = 0
let applicationBridgeGeneration = 0
let applicationBridgeNonce = ''
let applicationBridgeTimeout: ReturnType<typeof setTimeout> | undefined
let applicationBridgeMessageTimes: number[] = []
let applicationBridgeDiagnosticTimes: number[] = []
let refreshQueued = false

const MIN_DOCK_WIDTH = 260
const MAX_DOCK_WIDTH = 520

const currentDevice = computed(() => {
  const preset =
    DEVICE_PRESETS.find((device) => device.id === activeDevice.value) ?? DEVICE_PRESETS[0]
  const isPortrait = orientation.value === 'portrait'
  const isNaturallyPortrait = preset.orientation === 'portrait'
  if (isPortrait === isNaturallyPortrait) return preset
  return { ...preset, width: preset.height, height: preset.width }
})
const previewFrames = computed(() => {
  void store.state.sceneVersion
  return store.graph.getPages().flatMap((page) =>
    getBoardRoots(store.graph, page.id)
      .filter((frame) => frame.visible)
      .map<PreviewFrame>((frame) => ({
        id: frame.id,
        name: frame.name,
        pageId: page.id,
        pageName: page.name
      }))
  )
})
const hasMultiplePages = computed(() => store.graph.getPages().length > 1)
const preferredFrameId = computed(() => {
  const selectedFrame = previewFrames.value.find(
    (frame) => frame.pageId === store.state.currentPageId && store.state.selectedIds.has(frame.id)
  )
  if (selectedFrame) return selectedFrame.id
  const preferredBoardId = resolvePreferredBoardId(
    store.graph,
    store.state.currentPageId,
    store.state.selectedIds
  )
  const currentPageFrameIds = new Set(
    getBoardRoots(store.graph, store.state.currentPageId).map((frame) => frame.id)
  )
  return preferredBoardId && currentPageFrameIds.has(preferredBoardId)
    ? preferredBoardId
    : (previewFrames.value[0]?.id ?? null)
})
const activeFrame = computed(
  () => previewFrames.value.find((frame) => frame.id === activeFrameId.value) ?? null
)
const activeFrameIndex = computed(() =>
  previewFrames.value.findIndex((frame) => frame.id === activeFrameId.value)
)
const applicationScreens = computed(() => {
  void store.state.sceneVersion
  return store.graph.screenModel.screens
})
const availableApplicationBridgeBindings = computed(() => {
  void store.state.sceneVersion
  return store.graph.screenModel.codeBindings.filter(
    (binding) => binding.runtimeSelector?.trim() && store.graph.getNode(binding.designNodeId)
  )
})
const selectedApplicationBridgeBindings = computed(() => {
  const selectedIds = new Set(applicationBridgeSelectedIds.value)
  return availableApplicationBridgeBindings.value
    .filter((binding) => selectedIds.has(binding.designNodeId))
    .map((binding) => ({
      designNodeId: binding.designNodeId,
      runtimeSelector: binding.runtimeSelector ?? ''
    }))
})
const selectedApplicationBridgeBindingSnapshots = computed<ApplicationBridgeBindingSnapshot[]>(
  () => {
    const selectedIds = new Set(applicationBridgeSelectedIds.value)
    return availableApplicationBridgeBindings.value
      .filter((binding) => selectedIds.has(binding.designNodeId))
      .map((binding) => ({
        designNodeId: binding.designNodeId,
        runtimeSelector: binding.runtimeSelector ?? '',
        sourceFile: binding.sourceFile,
        symbol: binding.symbol ?? ''
      }))
  }
)
const applicationBridgeAllowedOrigins = computed(() => [
  window.location.origin,
  ...applicationBridgeParentOriginsDraft.value
    .split(/[\n,]/)
    .map((origin) => origin.trim())
    .filter(Boolean)
])
const applicationBridgeSnippet = computed(() =>
  generateApplicationDOMBridgeSnippet(
    selectedApplicationBridgeBindings.value,
    applicationBridgeAllowedOrigins.value
  )
)
const applicationBridgeCanEnable = computed(() =>
  Boolean(
    applicationBridgeSnippet.value &&
    applicationBridgeSnippet.value === applicationBridgeCopiedSnippet.value &&
    applicationBridgeBindingsMatch(
      applicationBridgeCopiedBindings.value,
      selectedApplicationBridgeBindingSnapshots.value
    )
  )
)
const activeApplicationScreen = computed(
  () =>
    applicationScreens.value.find((screen) => screen.id === activeApplicationScreenId.value) ?? null
)
const activeApplicationRoute = computed(
  () =>
    activeApplicationScreen.value?.route ?? activeApplicationScreen.value?.appBinding?.route ?? null
)
const activeApplicationRouteParamNames = computed(() =>
  [...(activeApplicationRoute.value?.matchAll(/:([A-Za-z][A-Za-z0-9_]*)/g) ?? [])].map(
    (match) => match[1] ?? ''
  )
)
const validatedApplicationBaseURL = computed(() => {
  const result = validateLocalApplicationURL(connectedApplicationURL.value, window.location.origin)
  return result.ok ? result.url : null
})
const applicationURL = computed(() => {
  if (!validatedApplicationBaseURL.value) return null
  return resolveApplicationScreenURL(
    validatedApplicationBaseURL.value,
    activeApplicationRoute.value,
    activeApplicationRouteParams.value
  )
})
const hasConnectedApplication = computed(() => validatedApplicationBaseURL.value !== null)
const applicationRouteError = computed(
  () => hasConnectedApplication.value && applicationURL.value === null
)
const hasApplicationPreview = computed(
  () => previewMode.value === 'application' && applicationURL.value !== null
)
/** Presenting a desktop screen uses the whole display, as the real site would. */
const fillsDisplay = computed(() => presenting.value && currentDevice.value.width >= 1024)
const barePresentation = computed(
  () => presenting.value && store.graph.screenModel.interactions.length > 0
)
const fitScale = computed(() => {
  const { width, height } = stageSize.value
  if (!width || !height) return 0.65
  return Math.min(
    1,
    Math.max(0.35, (width - 80) / currentDevice.value.width),
    Math.max(0.35, (height - 80) / currentDevice.value.height)
  )
})
const effectiveScale = computed(() =>
  zoom.value === 'fit' ? fitScale.value : Number(zoom.value) / 100
)
const frameStyle = computed(() => {
  if (fillsDisplay.value) return { width: '100%', height: '100%' }
  return {
    width: `${Math.round(currentDevice.value.width * effectiveScale.value)}px`,
    height: `${Math.round(currentDevice.value.height * effectiveScale.value)}px`
  }
})
const viewportStyle = computed(() => {
  if (fillsDisplay.value) return { width: '100%', height: '100%' }
  return {
    width: `${currentDevice.value.width}px`,
    height: `${currentDevice.value.height}px`,
    transform: `scale(${effectiveScale.value})`,
    transformOrigin: 'top left'
  }
})

/** Start on the device the screen was designed for. */
function selectDesignedDevice(): void {
  const frame = activeFrameId.value ? store.graph.getNode(activeFrameId.value) : undefined
  if (!frame) return
  const distance = (device: DevicePreset) =>
    Math.abs(device.width - frame.width) + Math.abs(device.height - frame.height) / 4
  const [closest] = [...DEVICE_PRESETS].sort((left, right) => distance(left) - distance(right))
  if (closest) activeDevice.value = closest.id
}

function downloadPrototype(): void {
  if (!artifact.value) return
  downloadBlob(
    new TextEncoder().encode(artifact.value.presentationHtml),
    `${store.state.documentName || 'prototype'}.html`,
    'text/html'
  )
}

function clampDockWidth(width: number): number {
  return Math.min(MAX_DOCK_WIDTH, Math.max(MIN_DOCK_WIDTH, Math.round(width)))
}
function recordLog(level: PreviewLogLevel, message: string): void {
  previewLogs.value = [
    {
      id: globalThis.crypto.randomUUID(),
      level,
      message,
      timestamp: new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      })
    },
    ...previewLogs.value
  ].slice(0, 80)
}
function clearPreviewLogs(): void {
  previewLogs.value = []
}
function startDockResize(side: 'chat' | 'logs', event: PointerEvent): void {
  event.preventDefault()
  stopDockResize?.()
  const startX = event.clientX
  const startWidth = side === 'chat' ? chatWidth.value : logsWidth.value
  const onMove = (moveEvent: PointerEvent) => {
    const delta = moveEvent.clientX - startX
    const nextWidth = side === 'chat' ? startWidth + delta : startWidth - delta
    if (side === 'chat') chatWidth.value = clampDockWidth(nextWidth)
    else logsWidth.value = clampDockWidth(nextWidth)
  }
  const onUp = () => {
    stopPointerMove?.()
    stopPointerUp?.()
    stopPointerMove = undefined
    stopPointerUp = undefined
    document.body.style.cursor = ''
    document.body.style.userSelect = ''
    stopDockResize = undefined
  }
  stopDockResize = onUp
  document.body.style.cursor = 'col-resize'
  document.body.style.userSelect = 'none'
  stopPointerMove = useEventListener(window, 'pointermove', onMove)
  stopPointerUp = useEventListener(window, 'pointerup', onUp, { once: true })
}
function syncActiveFrameId(): void {
  if (activeFrameId.value && previewFrames.value.some((frame) => frame.id === activeFrameId.value))
    return
  activeFrameId.value = preferredFrameId.value
}
function syncWorkspaceToFrame(frame: PreviewFrame): void {
  store.select([frame.id])
  if (frame.pageId === store.state.currentPageId) return
  void store
    .switchPage(frame.pageId)
    .then(() => store.select([frame.id]))
    .catch(() => undefined)
}
function requestRuntimeFrame(frameId: string): void {
  if (previewMode.value !== 'prototype') return
  previewIframe.value?.contentWindow?.postMessage(
    { type: 'open-pencil-select-frame', frameId },
    '*'
  )
}
function selectFrame(index: number): void {
  const frame = previewFrames.value[index]
  if (!frame) return
  activeFrameId.value = frame.id
  syncWorkspaceToFrame(frame)
  requestRuntimeFrame(frame.id)
}
function selectPreviousFrame(): void {
  if (activeFrameIndex.value > 0) selectFrame(activeFrameIndex.value - 1)
}
function selectNextFrame(): void {
  if (activeFrameIndex.value >= 0 && activeFrameIndex.value < previewFrames.value.length - 1)
    selectFrame(activeFrameIndex.value + 1)
}
function handleFrameChange(): void {
  const frame = activeFrame.value
  if (!frame) return
  syncWorkspaceToFrame(frame)
  requestRuntimeFrame(frame.id)
}
async function refresh(): Promise<void> {
  const generation = ++refreshGeneration
  loading.value = true
  error.value = ''
  recordLog('info', 'Génération du rendu Preview…')
  try {
    syncActiveFrameId()
    const nextArtifact = await generateBoardHTMLArtifact(store, activeFrameId.value ?? undefined)
    if (disposed || generation !== refreshGeneration) return
    artifact.value = nextArtifact
    if (nextArtifact) recordLog('success', 'Interface prête')
    else recordLog('warning', 'Aucun frame de niveau page disponible')
  } catch (cause) {
    if (disposed || generation !== refreshGeneration) return
    artifact.value = null
    error.value = cause instanceof Error ? cause.message : String(cause)
    recordLog('error', `Échec du rendu · ${error.value}`)
  } finally {
    if (!disposed && generation === refreshGeneration) loading.value = false
  }
}
function refreshPreview(): void {
  invalidateApplicationBridgeForNavigation()
  refreshKey.value += 1
  if (previewMode.value === 'prototype') void refresh()
}
function clearApplicationLoadTimeout(): void {
  if (applicationLoadTimeout) clearTimeout(applicationLoadTimeout)
  applicationLoadTimeout = undefined
  applicationLoadController?.abort()
  applicationLoadController = undefined
}
function clearApplicationBridgeTimeout(): void {
  if (applicationBridgeTimeout) clearTimeout(applicationBridgeTimeout)
  applicationBridgeTimeout = undefined
}
function revokeApplicationBridgeSession(): void {
  clearApplicationBridgeTimeout()
  applicationBridgeNonce = ''
  applicationBridgeGeneration++
  applicationBridgeMessageTimes = []
  applicationBridgeDiagnosticTimes = []
}
function invalidateApplicationBridgeForNavigation(): void {
  if (!applicationBridgeEnabled.value) return
  revokeApplicationBridgeSession()
  applicationBridgeState.value = 'waiting'
}
function createApplicationBridgeNonce(): string {
  const bytes = new Uint8Array(24)
  window.crypto.getRandomValues(bytes)
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}
function challengeApplicationFrame(): void {
  revokeApplicationBridgeSession()
  if (
    !applicationBridgeEnabled.value ||
    previewMode.value !== 'application' ||
    !previewIframe.value?.contentWindow
  ) {
    applicationBridgeState.value = 'disabled'
    return
  }
  applicationBridgeNonce = createApplicationBridgeNonce()
  const generation = applicationBridgeGeneration
  applicationBridgeState.value = 'waiting'
  previewIframe.value.contentWindow.postMessage(
    {
      protocol: APPLICATION_DOM_BRIDGE_PROTOCOL,
      version: APPLICATION_DOM_BRIDGE_VERSION,
      type: 'challenge',
      nonce: applicationBridgeNonce,
      generation
    },
    '*'
  )
  applicationBridgeTimeout = setTimeout(() => {
    if (generation !== applicationBridgeGeneration || applicationBridgeState.value !== 'waiting')
      return
    revokeApplicationBridgeSession()
    applicationBridgeState.value = 'error'
  }, 4000)
}
function getCurrentApplicationBridgeBinding(
  designNodeId: string
): ApplicationDOMBridgeBinding | null {
  if (!store.graph.getNode(designNodeId)) return null
  const copied = applicationBridgeCopiedBindings.value.find(
    (binding) => binding.designNodeId === designNodeId
  )
  const current = store.graph.screenModel.codeBindings.find(
    (binding) => binding.designNodeId === designNodeId
  )
  if (
    !copied?.runtimeSelector ||
    !current?.runtimeSelector ||
    copied.runtimeSelector !== current.runtimeSelector ||
    copied.sourceFile !== current.sourceFile ||
    copied.symbol !== (current.symbol ?? '')
  )
    return null
  return {
    designNodeId: copied.designNodeId,
    runtimeSelector: copied.runtimeSelector
  }
}
function selectApplicationBridgeNode(designNodeId: string): void {
  const node = store.graph.getNode(designNodeId)
  if (!node) return
  let pageId: string | null = null
  let ancestor = node
  while (ancestor.parentId) {
    const parent = store.graph.getNode(ancestor.parentId)
    if (!parent) break
    if (parent.type === 'CANVAS') {
      pageId = parent.id
      break
    }
    ancestor = parent
  }
  if (!pageId || pageId === store.state.currentPageId) {
    store.select([designNodeId])
    return
  }
  void store
    .switchPage(pageId)
    .then(() => store.select([designNodeId]))
    .catch(() => undefined)
}
function handleApplicationBridgeMessage(event: MessageEvent): boolean {
  if (
    !applicationBridgeEnabled.value ||
    previewMode.value !== 'application' ||
    event.source !== previewIframe.value?.contentWindow ||
    event.origin !== 'null' ||
    !applicationBridgeNonce
  ) {
    return false
  }
  const message = parseApplicationDOMBridgeMessage(event.data, {
    nonce: applicationBridgeNonce,
    generation: applicationBridgeGeneration
  })
  if (!message) return true
  if (message.type === 'ready') {
    clearApplicationBridgeTimeout()
    applicationBridgeState.value = 'ready'
    return true
  }
  const now = Date.now()
  if (message.type === 'diagnostic') {
    const binding = getCurrentApplicationBridgeBinding(message.designNodeId)
    if (!binding) return true
    const existing = applicationBridgeDiagnostics.value.some(
      (diagnostic) =>
        diagnostic.designNodeId === message.designNodeId && diagnostic.code === message.code
    )
    if (existing) return true
    if (applicationBridgeDiagnostics.value.length >= 32) {
      applicationBridgeDiagnosticsTruncated.value = true
      return true
    }
    applicationBridgeDiagnosticTimes = applicationBridgeDiagnosticTimes.filter(
      (time) => now - time < 1000
    )
    if (
      applicationBridgeDiagnosticTimes.length >= APPLICATION_DOM_BRIDGE_MAX_DIAGNOSTICS_PER_SECOND
    ) {
      applicationBridgeDiagnosticsTruncated.value = true
      return true
    }
    applicationBridgeDiagnosticTimes.push(now)
    applicationBridgeDiagnostics.value = [
      ...applicationBridgeDiagnostics.value,
      { designNodeId: message.designNodeId, code: message.code }
    ]
    return true
  }
  const binding = getCurrentApplicationBridgeBinding(message.designNodeId)
  if (!binding) return true
  applicationBridgeMessageTimes = applicationBridgeMessageTimes.filter((time) => now - time < 1000)
  if (applicationBridgeMessageTimes.length >= APPLICATION_DOM_BRIDGE_MAX_MESSAGES_PER_SECOND)
    return true
  applicationBridgeMessageTimes.push(now)
  if (message.type === 'select') {
    selectApplicationBridgeNode(message.designNodeId)
    return true
  }
  return true
}
function handleApplicationFrameLoad(): void {
  if (applicationBridgeEnabled.value) challengeApplicationFrame()
}
function toggleApplicationBridge(): void {
  if (applicationBridgeEnabled.value) {
    applicationBridgeEnabled.value = false
    revokeApplicationBridgeSession()
    applicationBridgeState.value = 'disabled'
    return
  }
  if (!applicationBridgeCanEnable.value) return
  applicationBridgeEnabled.value = true
  applicationBridgeDiagnostics.value = []
  applicationBridgeDiagnosticsTruncated.value = false
  challengeApplicationFrame()
}
async function copyApplicationBridgeSnippet(): Promise<void> {
  const snippet = applicationBridgeSnippet.value
  if (!snippet) return
  const snapshot = await copyBridgeSnippet(
    snippet,
    selectedApplicationBridgeBindingSnapshots.value,
    copy
  )
  // The bindings can change while the clipboard permission prompt is open.
  if (snippet !== applicationBridgeSnippet.value) return
  if (!snapshot) {
    applicationBridgeCopiedSnippet.value = ''
    applicationBridgeCopiedBindings.value = []
    applicationBridgeCopyError.value =
      'Copie automatique impossible. Autorisez l’accès au presse-papiers ou copiez le snippet affiché ci-dessous, puis confirmez la copie manuelle.'
    return
  }
  applicationBridgeCopiedSnippet.value = snapshot.snippet
  applicationBridgeCopiedBindings.value = snapshot.bindings
  applicationBridgeCopyError.value = ''
}
function confirmManualApplicationBridgeCopy(): void {
  const snippet = applicationBridgeSnippet.value
  if (!snippet) return
  const snapshot = createManualBridgeSnapshot(
    snippet,
    selectedApplicationBridgeBindingSnapshots.value
  )
  if (!snapshot) return
  applicationBridgeCopiedSnippet.value = snapshot.snippet
  applicationBridgeCopiedBindings.value = snapshot.bindings
  applicationBridgeCopyError.value = ''
}
function applicationBridgeDiagnosticLabel(code: ApplicationDOMBridgeDiagnosticCode): string {
  switch (code) {
    case 'invalid-selector':
      return 'Sélecteur CSS invalide'
    case 'unmatched':
      return 'Aucun élément ne correspond au sélecteur'
    case 'ambiguous':
      return 'Plusieurs éléments correspondent au sélecteur'
    case 'element-collision':
      return 'Plusieurs bindings pointent vers le même élément'
  }
}
async function startApplicationLoad(): Promise<void> {
  const generation = ++applicationLoadGeneration
  clearApplicationLoadTimeout()
  const url = validatedApplicationBaseURL.value
  if (previewMode.value !== 'application' || !url) {
    applicationLoadState.value = 'idle'
    return
  }
  applicationLoadState.value = 'loading'
  const controller = new AbortController()
  applicationLoadController = controller
  applicationLoadTimeout = setTimeout(() => {
    if (generation !== applicationLoadGeneration) return
    applicationLoadState.value = 'error'
    applicationLoadTimeout = undefined
    controller.abort()
  }, 5000)
  try {
    await fetch(url, {
      method: 'GET',
      mode: 'no-cors',
      redirect: 'follow',
      cache: 'no-store',
      credentials: 'omit',
      signal: controller.signal
    })
    if (generation !== applicationLoadGeneration) return
    clearApplicationLoadTimeout()
    applicationLoadState.value = 'ready'
  } catch {
    if (generation !== applicationLoadGeneration) return
    clearApplicationLoadTimeout()
    applicationLoadState.value = 'error'
  }
}
function connectApplication(): void {
  const result = validateLocalApplicationURL(applicationURLDraft.value, window.location.origin)
  if (!result.ok) {
    applicationConnectionError.value = result.error
    return
  }
  connectedApplicationURL.value = result.url
  applicationURLDraft.value = result.url
  applicationConnectionError.value = ''
  previewMode.value = 'application'
  refreshKey.value += 1
}
function disconnectApplication(): void {
  applicationBridgeEnabled.value = false
  revokeApplicationBridgeSession()
  applicationBridgeState.value = 'disabled'
  applicationLoadGeneration++
  clearApplicationLoadTimeout()
  applicationLoadState.value = 'idle'
  connectedApplicationURL.value = ''
  applicationURLDraft.value = ''
  applicationConnectionError.value = ''
}
function editApplicationURL(): void {
  const previousURL = connectedApplicationURL.value
  disconnectApplication()
  applicationURLDraft.value = previousURL
}
function handlePreviewMessage(event: MessageEvent): void {
  if (event.source !== previewIframe.value?.contentWindow) return
  if (previewMode.value === 'application') {
    handleApplicationBridgeMessage(event)
    return
  }
  if (previewMode.value !== 'prototype') return
  if (event.data?.type !== 'open-pencil-preview-frame' || typeof event.data.frameId !== 'string')
    return
  const frame = previewFrames.value.find((candidate) => candidate.id === event.data.frameId)
  if (!frame || frame.id === activeFrameId.value) return
  activeFrameId.value = frame.id
  syncWorkspaceToFrame(frame)
}
function scheduleRefresh(): void {
  if (refreshQueued) return
  refreshQueued = true
  queueMicrotask(() => {
    refreshQueued = false
    if (!disposed) void refresh()
  })
}
function updateStageSize(): void {
  const element = stageRef.value
  if (element)
    stageSize.value = {
      width: element.clientWidth,
      height: element.clientHeight
    }
}

watch(() => [store.state.sceneVersion, store.state.currentPageId], scheduleRefresh)
watch(
  applicationScreens,
  (screens) => {
    if (
      activeApplicationScreenId.value &&
      screens.some((screen) => screen.id === activeApplicationScreenId.value)
    ) {
      return
    }
    activeApplicationScreenId.value =
      store.graph.screenModel.entryScreenId ?? screens[0]?.id ?? null
  },
  { immediate: true }
)
watch(activeApplicationScreenId, () => {
  activeApplicationRouteParams.value = {}
})
watch(
  connectedApplicationURL,
  (url) => {
    if (!url) return
    const result = validateLocalApplicationURL(url, window.location.origin)
    if (!result.ok) {
      connectedApplicationURL.value = ''
      applicationURLDraft.value = ''
      return
    }
    if (result.url !== url) connectedApplicationURL.value = result.url
  },
  { immediate: true }
)
watch(
  () => [connectedApplicationURL.value, refreshKey.value, previewMode.value],
  ([url, refreshKeyValue, mode], [previousURL, previousRefreshKey, previousMode]) => {
    if (mode !== 'application') {
      if (url !== previousURL) {
        applicationLoadGeneration++
        clearApplicationLoadTimeout()
        applicationLoadState.value = 'idle'
      } else if (previousMode === 'application' && applicationLoadState.value === 'loading') {
        applicationLoadGeneration++
        clearApplicationLoadTimeout()
        applicationLoadState.value = 'idle'
      }
      return
    }

    if (
      url &&
      (url !== previousURL ||
        refreshKeyValue !== previousRefreshKey ||
        applicationLoadState.value === 'idle')
    ) {
      void startApplicationLoad()
    }
  },
  { flush: 'post' }
)
watch(
  () =>
    JSON.stringify([
      applicationBridgeSnippet.value,
      selectedApplicationBridgeBindingSnapshots.value
    ]),
  () => {
    applicationBridgeCopiedSnippet.value = ''
    applicationBridgeCopiedBindings.value = []
    applicationBridgeCopyError.value = ''
    if (applicationBridgeEnabled.value) {
      applicationBridgeEnabled.value = false
      revokeApplicationBridgeSession()
      applicationBridgeState.value = 'disabled'
    }
  }
)
watch(
  applicationURL,
  (url, previousURL) => {
    if (url !== previousURL) invalidateApplicationBridgeForNavigation()
  },
  { flush: 'sync' }
)
watch(previewMode, (mode) => {
  if (mode === 'application') return
  applicationBridgeEnabled.value = false
  revokeApplicationBridgeSession()
  applicationBridgeState.value = 'disabled'
})
watch(
  () => [...store.state.selectedIds].join(','),
  () => {
    const nextFrameId = preferredFrameId.value
    if (nextFrameId && nextFrameId !== activeFrameId.value) {
      activeFrameId.value = nextFrameId
      requestRuntimeFrame(nextFrameId)
    }
  }
)
onMounted(async () => {
  if (externalTerminalPanel) {
    await nextTick()
    terminalTeleportTarget.value = document.getElementById('develop-terminal-slot')
  }
  stopPreviewMessage = useEventListener(window, 'message', handlePreviewMessage)
  await refresh()
  selectDesignedDevice()
  await nextTick()
  updateStageSize()
  resizeObserver = new ResizeObserver(updateStageSize)
  if (stageRef.value) resizeObserver.observe(stageRef.value)
})
onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  stopPreviewMessage?.()
  stopDockResize?.()
  applicationLoadGeneration++
  clearApplicationLoadTimeout()
  applicationBridgeEnabled.value = false
  revokeApplicationBridgeSession()
  disposed = true
  refreshGeneration++
})
watch(activeDevice, (device) => {
  orientation.value =
    DEVICE_PRESETS.find((preset) => preset.id === device)?.orientation ?? 'landscape'
})
</script>

<template>
  <section
    data-test-id="preview-workspace"
    class="preview-shell relative flex min-w-0 flex-1 overflow-hidden"
  >
    <Teleport
      v-if="!externalTerminalPanel || terminalTeleportTarget"
      :to="terminalTeleportTarget ?? '#develop-terminal-slot'"
      :disabled="!externalTerminalPanel"
    >
      <aside
        v-if="externalTerminalPanel || showLogs"
        v-show="externalTerminalPanel ? terminalVisible : showLogs"
        data-test-id="preview-terminal-dock"
        :style="externalTerminalPanel ? undefined : { width: `${logsWidth}px` }"
        :class="[
          'relative flex min-w-0 overflow-hidden',
          externalTerminalPanel
            ? 'h-full w-full flex-1 border-l border-border'
            : 'preview-dock shrink-0 border-r border-border'
        ]"
      >
        <div
          v-if="!externalTerminalPanel"
          role="separator"
          aria-orientation="vertical"
          aria-label="Redimensionner le terminal"
          :aria-valuenow="logsWidth"
          :aria-valuemin="MIN_DOCK_WIDTH"
          :aria-valuemax="MAX_DOCK_WIDTH"
          data-test-id="preview-logs-resizer"
          class="absolute right-[-3px] top-0 z-40 h-full w-1 cursor-col-resize transition-colors hover:bg-accent/60"
          @pointerdown="startDockResize('logs', $event)"
        />
        <PreviewLogsPanel
          :closable="!externalTerminalPanel"
          :entries="previewLogs"
          @close="showLogs = false"
          @clear="clearPreviewLogs"
        />
      </aside>
    </Teleport>

    <main ref="stageRef" class="preview-stage relative flex min-w-0 flex-1 overflow-auto">
      <div
        class="relative z-10 flex min-h-full min-w-full items-center justify-center"
        :class="fillsDisplay ? 'h-full' : 'p-8'"
      >
        <div
          v-if="
            previewMode === 'prototype'
              ? artifact
              : hasApplicationPreview && applicationLoadState !== 'error'
          "
          class="relative overflow-visible"
          :class="{ 'preview-viewport-frame': !fillsDisplay }"
          :style="frameStyle"
          data-test-id="preview-viewport"
        >
          <Tip
            as-child
            :key="`${previewMode}-${refreshKey}`"
            :label="
              previewMode === 'application' ? 'Application preview' : 'OpenPencil prototype preview'
            "
          >
            <iframe
              ref="previewIframe"
              @load="handleApplicationFrameLoad"
              :src="previewMode === 'application' ? (applicationURL ?? undefined) : undefined"
              :srcdoc="
                previewMode === 'prototype'
                  ? (artifact?.presentationHtml ?? artifact?.html)
                  : undefined
              "
              sandbox="allow-forms allow-modals allow-popups allow-scripts"
              class="absolute left-0 top-0 block origin-top-left border-0 bg-white"
              :style="viewportStyle"
            />
          </Tip>
        </div>
        <div
          v-else-if="previewMode === 'application' && applicationRouteError"
          class="preview-empty-state w-[min(560px,calc(100vw-4rem))] text-left"
          data-test-id="application-preview-route-error"
        >
          <h2 class="text-sm font-semibold text-surface">Route Screen invalide</h2>
          <p class="mt-2 text-xs leading-relaxed text-muted">
            Cette route sortirait de l’origine locale connectée. Revenez à l’URL actuelle ou
            corrigez la route dans Design.
          </p>
          <button
            type="button"
            class="mt-4 rounded-lg bg-accent px-3 py-2 text-xs font-semibold text-inverted"
            data-test-id="application-preview-use-root"
            @click="activeApplicationScreenId = null"
          >
            Ouvrir l’URL actuelle
          </button>
        </div>
        <form
          v-else-if="previewMode === 'application' && !hasConnectedApplication"
          class="preview-empty-state w-[min(560px,calc(100vw-4rem))] text-left"
          data-test-id="application-preview-connect"
          @submit.prevent="connectApplication"
        >
          <div class="mb-4 flex items-center gap-3">
            <span class="grid size-10 place-items-center rounded-xl bg-accent/15 text-accent"
              ><icon-lucide-plug class="size-5"
            /></span>
            <div>
              <h2 class="text-sm font-semibold text-surface">Connecter une application locale</h2>
              <p class="mt-1 text-xs leading-relaxed text-muted">
                Démarrez le serveur de développement dans votre terminal, puis entrez son URL.
              </p>
            </div>
          </div>
          <label for="application-preview-url" class="mb-1.5 block text-[11px] text-muted"
            >URL du serveur local</label
          >
          <div class="flex gap-2">
            <input
              id="application-preview-url"
              v-model="applicationURLDraft"
              type="url"
              inputmode="url"
              autocomplete="url"
              placeholder="http://localhost:5173"
              class="min-w-0 flex-1 rounded-lg border border-border bg-canvas px-3 py-2 text-xs text-surface outline-none placeholder:text-muted focus:border-accent/50"
              data-test-id="application-preview-url"
            />
            <button
              type="submit"
              class="rounded-lg bg-accent px-3 py-2 text-xs font-semibold text-inverted"
              data-test-id="application-preview-connect-button"
            >
              Vérifier et connecter
            </button>
          </div>
          <p
            v-if="applicationConnectionError"
            role="alert"
            class="mt-2 text-xs text-[var(--color-error)]"
          >
            {{ applicationConnectionError }}
          </p>
          <div class="mt-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
            <p class="min-w-0 flex-1 text-[10px] leading-relaxed text-muted">
              L’application doit déjà tourner dans un autre terminal. Seule l’URL de départ est
              vérifiée ; le mode Prototype affiche la maquette sans serveur externe.
            </p>
            <button
              type="button"
              class="shrink-0 rounded-md px-2 py-1.5 text-[10px] font-medium text-surface hover:bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              data-test-id="application-preview-open-prototype"
              @click="previewMode = 'prototype'"
            >
              Ouvrir le prototype
            </button>
          </div>
        </form>
        <div
          v-else-if="previewMode === 'application' && applicationLoadState === 'error'"
          class="preview-empty-state w-[min(560px,calc(100vw-4rem))] text-left"
          role="alert"
          data-test-id="application-preview-error"
        >
          <div class="mb-3 flex items-center gap-3">
            <span
              class="grid size-10 shrink-0 place-items-center rounded-xl bg-[var(--color-error)]/10 text-[var(--color-error)]"
            >
              <icon-lucide-wifi-off class="size-5" />
            </span>
            <div>
              <h2 class="text-sm font-semibold text-surface">Serveur local inaccessible</h2>
              <p class="mt-1 break-all text-xs text-muted">{{ connectedApplicationURL }}</p>
            </div>
          </div>
          <p class="text-xs leading-relaxed text-muted">
            Le serveur local ne répond pas. Vérifiez-le, puis réessayez. Si vous n’avez pas encore
            démarré l’application, revenez au prototype ou modifiez son URL.
          </p>
          <div class="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              class="rounded-lg bg-accent px-3 py-2 text-xs font-semibold text-inverted"
              data-test-id="application-preview-retry"
              @click="refreshPreview"
            >
              Réessayer
            </button>
            <button
              type="button"
              class="rounded-lg border border-border px-3 py-2 text-xs font-medium text-surface hover:bg-hover"
              data-test-id="application-preview-edit-url"
              @click="editApplicationURL"
            >
              Modifier l’URL
            </button>
            <button
              type="button"
              class="rounded-lg border border-border px-3 py-2 text-xs font-medium text-surface hover:bg-hover"
              data-test-id="application-preview-return-to-prototype"
              @click="previewMode = 'prototype'"
            >
              Ouvrir le prototype
            </button>
          </div>
        </div>
        <div v-else data-test-id="preview-empty" class="preview-empty-state">
          <icon-lucide-monitor-up class="mb-3 size-6 text-muted" />
          <h2 class="text-sm font-semibold text-surface">Aucune interface à prévisualiser</h2>
          <p class="mt-2 max-w-sm text-xs leading-relaxed text-muted">
            Créez un frame de niveau page dans Design pour lancer la Preview.
          </p>
        </div>
      </div>

      <div v-if="loading" class="preview-status-toast" role="status">Rendu en cours…</div>
      <div v-if="error" class="preview-error-toast" role="alert">
        {{ error }}
      </div>
      <div
        v-if="previewMode === 'application' && applicationLoadState === 'loading'"
        class="preview-status-toast"
        role="status"
        data-test-id="application-preview-status"
      >
        Vérification du serveur local…
      </div>
      <div
        v-if="previewMode === 'application' && applicationLoadState === 'ready'"
        class="preview-status-toast"
        role="status"
        data-test-id="application-preview-status"
      >
        Serveur local joignable
      </div>

      <section
        v-if="showApplicationBridge && previewMode === 'application' && connectedApplicationURL"
        class="application-bridge-panel absolute bottom-14 left-1/2 z-40 w-[min(440px,calc(100vw-2rem))] -translate-x-1/2 overflow-hidden rounded-xl border border-border bg-panel text-left shadow-2xl"
        data-test-id="application-dom-bridge-panel"
        aria-label="Pont DOM vers Design"
      >
        <header class="flex items-center justify-between border-b border-border px-3 py-2.5">
          <div>
            <h2 class="text-xs font-semibold text-surface">Pont DOM ↔ Design</h2>
            <p class="mt-0.5 text-[10px] text-muted">Sélection en lecture seule</p>
          </div>
          <button
            type="button"
            class="preview-control-button"
            aria-label="Fermer le pont DOM"
            @click="showApplicationBridge = false"
          >
            <icon-lucide-x class="size-3.5" />
          </button>
        </header>

        <div class="max-h-[min(62vh,520px)] space-y-3 overflow-y-auto p-3">
          <p class="text-[10px] leading-relaxed text-muted">
            Cochez les éléments liés à cette application, copiez le snippet dans son code, puis
            activez le pont. OpenPencil n’injecte aucun script.
          </p>
          <fieldset class="space-y-1.5" :disabled="applicationBridgeEnabled">
            <legend class="mb-1 text-[10px] font-medium text-surface">
              Bindings inclus dans le snippet ({{ selectedApplicationBridgeBindings.length }})
            </legend>
            <label
              v-for="binding in availableApplicationBridgeBindings.slice(0, 256)"
              :key="binding.designNodeId"
              class="flex cursor-pointer items-start gap-2 rounded-md px-2 py-1.5 hover:bg-hover"
            >
              <input
                v-model="applicationBridgeSelectedIds"
                type="checkbox"
                :value="binding.designNodeId"
                class="mt-0.5 accent-accent"
                :data-test-id="`application-dom-bridge-binding-${binding.designNodeId}`"
              />
              <span class="min-w-0 flex-1">
                <span class="block truncate text-[10px] text-surface">
                  {{ store.graph.getNode(binding.designNodeId)?.name ?? binding.designNodeId }}
                  <span class="text-muted">· {{ binding.sourceFile }}</span>
                </span>
                <code class="block truncate text-[9px] text-muted">{{
                  binding.runtimeSelector
                }}</code>
              </span>
            </label>
            <p
              v-if="availableApplicationBridgeBindings.length === 0"
              class="px-2 py-2 text-[10px] text-muted"
            >
              Aucun binding de nœud avec sélecteur runtime. Ajoutez-en dans Properties.
            </p>
            <p
              v-else-if="availableApplicationBridgeBindings.length > 256"
              class="px-2 text-[10px] text-muted"
            >
              Seuls les 256 premiers bindings peuvent être inclus.
            </p>
          </fieldset>

          <label class="block text-[10px] text-muted" for="application-dom-bridge-origins">
            Autres origines OpenPencil autorisées (une par ligne)
          </label>
          <textarea
            id="application-dom-bridge-origins"
            v-model="applicationBridgeParentOriginsDraft"
            rows="2"
            placeholder="https://open-pencil.example"
            class="w-full resize-y rounded-md border border-border bg-canvas px-2 py-1.5 font-mono text-[10px] text-surface outline-none focus:border-accent/50"
            data-test-id="application-dom-bridge-origins"
          />

          <div class="flex flex-wrap gap-2">
            <button
              type="button"
              class="rounded-md bg-accent px-2.5 py-1.5 text-[10px] font-medium text-inverted disabled:opacity-40"
              :disabled="!applicationBridgeSnippet || applicationBridgeEnabled"
              data-test-id="application-dom-bridge-copy"
              @click="copyApplicationBridgeSnippet"
            >
              Copier le snippet
            </button>
            <button
              type="button"
              class="rounded-md border border-border px-2.5 py-1.5 text-[10px] text-surface disabled:opacity-40"
              :disabled="!applicationBridgeCanEnable && !applicationBridgeEnabled"
              :aria-pressed="applicationBridgeEnabled"
              data-test-id="application-dom-bridge-toggle"
              @click="toggleApplicationBridge"
            >
              {{ applicationBridgeEnabled ? 'Désactiver le pont' : 'Activer le pont' }}
            </button>
          </div>
          <AppAlert
            v-if="applicationBridgeCopyError"
            tone="error"
            heading="Impossible de copier le snippet"
            :description="applicationBridgeCopyError"
          />
          <label
            v-if="applicationBridgeCopyError"
            class="block space-y-1 text-[10px] text-muted"
            for="application-dom-bridge-manual-copy"
          >
            <span>Snippet à copier manuellement</span>
            <textarea
              id="application-dom-bridge-manual-copy"
              :value="applicationBridgeSnippet"
              readonly
              rows="5"
              class="w-full resize-y rounded-md border border-border bg-canvas px-2 py-1.5 font-mono text-[9px] text-surface"
              data-test-id="application-dom-bridge-manual-copy"
            />
          </label>
          <button
            v-if="applicationBridgeCopyError"
            type="button"
            class="rounded-md border border-border px-2.5 py-1.5 text-[10px] text-surface"
            data-test-id="application-dom-bridge-confirm-manual-copy"
            @click="confirmManualApplicationBridgeCopy"
          >
            Confirmer la copie manuelle
          </button>
          <p
            v-if="applicationBridgeState !== 'disabled'"
            class="text-[10px] text-muted"
            role="status"
            data-test-id="application-dom-bridge-status"
          >
            {{
              applicationBridgeState === 'ready'
                ? 'Pont prêt · les clics continuent dans l’application.'
                : applicationBridgeState === 'waiting'
                  ? 'En attente du snippet dans l’application…'
                  : 'Snippet non détecté ou handshake expiré.'
            }}
          </p>
          <ul
            v-if="applicationBridgeDiagnostics.length > 0"
            class="space-y-1 rounded-md border border-border p-2 text-[9px] text-muted"
            data-test-id="application-dom-bridge-diagnostics"
          >
            <li v-if="applicationBridgeDiagnosticsTruncated" role="note">
              Diagnostics supplémentaires masqués (limite de sécurité atteinte).
            </li>
            <li
              v-for="(diagnostic, index) in applicationBridgeDiagnostics"
              :key="`${diagnostic.designNodeId}-${diagnostic.code}-${index}`"
            >
              {{ applicationBridgeDiagnosticLabel(diagnostic.code) }} ·
              {{ store.graph.getNode(diagnostic.designNodeId)?.name ?? diagnostic.designNodeId }}
            </li>
          </ul>
          <details v-if="applicationBridgeSnippet" class="text-[10px]">
            <summary class="cursor-pointer text-muted">Afficher le code généré</summary>
            <textarea
              readonly
              :value="applicationBridgeSnippet"
              rows="8"
              class="mt-2 w-full resize-y rounded-md border border-border bg-canvas p-2 font-mono text-[9px] text-surface"
              data-test-id="application-dom-bridge-snippet"
            />
          </details>
        </div>
      </section>

      <!-- A presented prototype with its own navigation is shown bare; Escape leaves fullscreen. -->
      <div v-show="!barePresentation" class="preview-controls" data-test-id="preview-controls">
        <div class="preview-mode-group" role="group" aria-label="Mode d’aperçu">
          <button
            type="button"
            data-test-id="preview-mode-prototype"
            :aria-pressed="previewMode === 'prototype'"
            :class="[
              'preview-mode-button',
              previewMode === 'prototype' && 'preview-mode-button-active'
            ]"
            @click="previewMode = 'prototype'"
          >
            Prototype
          </button>
          <button
            type="button"
            data-test-id="preview-mode-application"
            :aria-pressed="previewMode === 'application'"
            :class="[
              'preview-mode-button',
              previewMode === 'application' && 'preview-mode-button-active'
            ]"
            @click="previewMode = 'application'"
          >
            Application
          </button>
        </div>
        <span class="preview-control-divider" aria-hidden="true" />
        <template v-if="previewMode === 'prototype'">
          <template v-if="previewFrames.length > 1">
            <button
              type="button"
              aria-label="Interface précédente"
              class="preview-control-button"
              :disabled="activeFrameIndex <= 0"
              @click="selectPreviousFrame"
            >
              <icon-lucide-chevron-left class="size-3.5" />
            </button>
            <select
              v-model="activeFrameId"
              aria-label="Interface de prévisualisation"
              class="preview-select preview-frame-select"
              @change="handleFrameChange"
            >
              <option v-for="(frame, index) in previewFrames" :key="frame.id" :value="frame.id">
                {{ hasMultiplePages ? `${frame.pageName} · ` : '' }}{{ frame.name }} ·
                {{ index + 1 }}/{{ previewFrames.length }}
              </option>
            </select>
            <button
              type="button"
              aria-label="Interface suivante"
              class="preview-control-button"
              :disabled="activeFrameIndex < 0 || activeFrameIndex >= previewFrames.length - 1"
              @click="selectNextFrame"
            >
              <icon-lucide-chevron-right class="size-3.5" />
            </button>
          </template>
          <Tip as-child v-else :label="previewFrames[0]?.name ?? 'Aucune interface'">
            <span class="preview-frame-label" data-test-id="preview-frame-label">
              {{ previewFrames[0]?.name ?? 'Aucune interface' }}
            </span>
          </Tip>
        </template>
        <template v-else>
          <select
            v-if="connectedApplicationURL"
            v-model="activeApplicationScreenId"
            aria-label="Screen route de l’application"
            class="preview-select max-w-44"
            data-test-id="application-preview-screen"
          >
            <option :value="null">Route actuelle</option>
            <option
              v-for="screen in applicationScreens.filter(
                (screen) => screen.route || screen.appBinding?.route
              )"
              :key="screen.id"
              :value="screen.id"
            >
              {{ screen.name }} · {{ screen.route ?? screen.appBinding?.route }}
            </option>
          </select>
          <input
            v-for="name in activeApplicationRouteParamNames"
            :key="name"
            v-model="activeApplicationRouteParams[name]"
            :aria-label="`Paramètre de route ${name}`"
            :placeholder="name"
            class="preview-select w-20"
            :data-test-id="`application-route-param-${name}`"
          />
          <Tip
            as-child
            v-if="connectedApplicationURL"
            :label="applicationURL ?? connectedApplicationURL"
          >
            <span class="max-w-48 truncate px-2 text-[10px] text-muted">{{
              applicationURL ?? connectedApplicationURL
            }}</span>
          </Tip>
          <Tip as-child v-if="connectedApplicationURL" label="Changer d’application">
            <button
              type="button"
              aria-label="Déconnecter l’application locale"
              class="preview-control-button"
              data-test-id="application-preview-disconnect"
              @click="disconnectApplication"
            >
              <icon-lucide-unplug class="size-3.5" />
            </button>
          </Tip>
          <Tip as-child v-if="connectedApplicationURL" label="Pont DOM vers Design">
            <button
              type="button"
              aria-label="Configurer le pont DOM vers Design"
              class="preview-control-button px-2 text-[10px]"
              :aria-pressed="showApplicationBridge"
              data-test-id="application-dom-bridge-open"
              @click="showApplicationBridge = !showApplicationBridge"
            >
              DOM ↔ Design
            </button>
          </Tip>
        </template>
        <span class="preview-control-divider" aria-hidden="true" />
        <Tip as-child :label="`${currentDevice.width} × ${currentDevice.height} px`">
          <select
            v-model="activeDevice"
            aria-label="Taille de l’aperçu"
            class="preview-select preview-device-select"
          >
            <option v-for="device in DEVICE_PRESETS" :key="device.id" :value="device.id">
              {{ device.label }}
            </option>
          </select>
        </Tip>
        <select v-model="zoom" aria-label="Zoom de la Preview" class="preview-select w-12">
          <option v-for="option in ZOOM_OPTIONS" :key="option.id" :value="option.id">
            {{ option.label }}
          </option>
        </select>
        <button
          type="button"
          aria-label="Actualiser la Preview"
          class="preview-control-button"
          :disabled="loading"
          @click="refreshPreview"
        >
          <icon-lucide-refresh-cw class="size-3.5" :class="loading ? 'animate-spin' : ''" />
        </button>
        <Tip
          v-if="previewMode === 'prototype' && artifact"
          as-child
          label="Télécharger pour tester sur un appareil"
        >
          <button
            type="button"
            class="preview-control-button"
            data-test-id="preview-download"
            aria-label="Télécharger le prototype"
            @click="downloadPrototype"
          >
            <icon-lucide-download class="size-3.5" />
          </button>
        </Tip>
        <Tip
          v-if="canPresent"
          as-child
          :label="presenting ? 'Quitter la présentation' : 'Présenter'"
        >
          <button
            type="button"
            class="preview-control-button"
            data-test-id="preview-present"
            :aria-label="presenting ? 'Quitter la présentation' : 'Présenter'"
            :aria-pressed="presenting"
            @click="togglePresentation"
          >
            <icon-lucide-minimize v-if="presenting" class="size-3.5" />
            <icon-lucide-maximize v-else class="size-3.5" />
          </button>
        </Tip>
      </div>

      <Tip
        as-child
        v-if="!presenting && !showLogs && !externalLogsLauncher && !externalTerminalPanel"
        label="Afficher le terminal"
      >
        <button
          type="button"
          data-test-id="preview-toggle-logs"
          aria-label="Afficher le terminal du Preview"
          class="preview-floating-toggle preview-floating-toggle-left"
          @click="showLogs = true"
        >
          <icon-lucide-terminal class="size-4" />
        </button>
      </Tip>
      <Tip as-child v-if="!presenting && !showChat" label="Afficher le Chat">
        <button
          type="button"
          data-test-id="preview-toggle-chat"
          aria-label="Afficher le Chat du Preview"
          class="preview-floating-toggle preview-floating-toggle-right"
          @click="showChat = true"
        >
          <icon-lucide-sparkles class="size-4" />
        </button>
      </Tip>
    </main>

    <aside
      v-if="showChat"
      data-test-id="preview-chat-panel"
      :style="{ width: `${chatWidth}px` }"
      class="preview-dock relative flex min-w-0 shrink-0 flex-col overflow-hidden border-l border-border"
    >
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Redimensionner le Chat"
        :aria-valuenow="chatWidth"
        :aria-valuemin="MIN_DOCK_WIDTH"
        :aria-valuemax="MAX_DOCK_WIDTH"
        data-test-id="preview-chat-resizer"
        class="absolute left-[-3px] top-0 z-40 h-full w-1 cursor-col-resize transition-colors hover:bg-accent/60"
        @pointerdown="startDockResize('chat', $event)"
      />
      <PropertiesPanel code-mode @collapse="showChat = false" @expand="showChat = true" />
    </aside>
  </section>
</template>

<style scoped>
.preview-shell {
  background: var(--color-canvas);
}
.preview-dock,
.preview-controls {
  background: var(--color-panel);
}
.preview-stage {
  background: var(--color-canvas);
}
.preview-viewport-frame {
  border: 1px solid var(--color-border);
  box-shadow: 0 24px 70px rgb(0 0 0 / 0.24);
}
.preview-empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  border: 1px solid var(--color-border);
  border-radius: 12px;
  background: var(--color-panel);
  padding: 32px;
  text-align: center;
}
.preview-status-toast,
.preview-error-toast {
  position: absolute;
  bottom: 16px;
  left: 50%;
  z-index: 20;
  transform: translateX(-50%);
  border: 1px solid var(--color-border);
  border-radius: 8px;
  background: var(--color-panel);
  padding: 7px 10px;
  color: var(--color-muted);
  font-size: 10px;
  box-shadow: 0 12px 28px rgb(0 0 0 / 0.2);
}
.preview-error-toast {
  color: oklch(0.82 0.09 25);
}
.preview-controls {
  position: absolute;
  bottom: 16px;
  left: 50%;
  z-index: 30;
  display: flex;
  max-width: calc(100% - 24px);
  align-items: center;
  gap: 5px;
  transform: translateX(-50%);
  border: 1px solid var(--color-border);
  border-radius: 9px;
  padding: 4px 6px;
  box-shadow: 0 4px 16px rgb(0 0 0 / 0.16);
  white-space: nowrap;
}
.preview-mode-group {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  border-radius: 7px;
  padding: 2px;
  background: var(--color-canvas);
}
.preview-mode-button {
  display: inline-flex;
  height: 26px;
  align-items: center;
  justify-content: center;
  border-radius: 5px;
  padding-inline: 7px;
  color: var(--color-muted);
  font-size: 11px;
  transition:
    background-color 160ms ease,
    color 160ms ease;
}
.preview-mode-button:hover {
  color: var(--color-surface);
}
.preview-mode-button-active {
  background: var(--color-hover);
  color: var(--color-surface);
}
.preview-control-button {
  display: inline-flex;
  height: 30px;
  min-width: 30px;
  align-items: center;
  justify-content: center;
  border-radius: 6px;
  color: var(--color-muted);
  transition:
    background-color 160ms ease,
    color 160ms ease;
}
.preview-control-button:hover {
  background: var(--color-hover);
  color: var(--color-surface);
}
.preview-control-button:disabled {
  cursor: not-allowed;
  opacity: 0.35;
}
.preview-control-divider {
  height: 20px;
  width: 1px;
  margin-inline: 3px;
  background: var(--color-border);
}
.preview-select {
  min-width: 0;
  cursor: pointer;
  appearance: none;
  border-radius: 6px;
  background: transparent;
  color: var(--color-surface);
  font-size: 11px;
  outline: none;
  white-space: nowrap;
}
.preview-frame-select {
  width: min(132px, 19vw);
}
.preview-device-select {
  width: min(138px, 19vw);
}
.preview-frame-label {
  max-width: min(132px, 19vw);
  overflow: hidden;
  padding-inline: 7px;
  color: var(--color-surface);
  font-size: 11px;
  text-overflow: ellipsis;
}
.preview-select:hover {
  background: var(--color-hover);
}
.preview-select option {
  background: var(--color-panel);
  color: var(--color-surface);
}
.preview-floating-toggle {
  position: absolute;
  top: 50%;
  z-index: 40;
  display: grid;
  height: 36px;
  width: 36px;
  place-items: center;
  transform: translateY(-50%);
  border: 1px solid var(--color-border);
  border-radius: 50%;
  background: var(--color-panel);
  color: var(--color-muted);
  box-shadow: 0 12px 30px rgb(0 0 0 / 0.22);
  transition:
    background-color 160ms ease,
    color 160ms ease,
    transform 160ms ease;
}
.preview-floating-toggle:hover {
  background: var(--color-hover);
  color: var(--color-surface);
  transform: translateY(calc(-50% - 1px));
}
.preview-floating-toggle-left {
  left: 12px;
}
.preview-floating-toggle-right {
  right: 12px;
}
.preview-control-button:focus-visible,
.preview-select:focus-visible,
.preview-floating-toggle:focus-visible {
  outline: 2px solid color-mix(in srgb, var(--color-accent) 65%, transparent);
  outline-offset: 2px;
}
@media (max-width: 720px) {
  .preview-controls {
    max-width: calc(100% - 72px);
    overflow: auto;
  }
  .preview-device-select {
    width: 112px;
  }
  .preview-frame-select,
  .preview-frame-label {
    max-width: 120px;
  }
  .preview-floating-toggle {
    height: 32px;
    width: 32px;
  }
}
</style>
