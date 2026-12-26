import {
  resolveEntryScreen,
  validateScreenModel,
  type SceneGraph,
  type SceneNode,
  type ScreenModel,
  type ScreenTransitionIntent
} from '@open-pencil/scene-graph'

import type { EditorStore } from '@/app/editor/active-store'
import { getBoardRoots } from '@/app/editor/boards/scope'

import {
  createBoardSnapshot,
  type BoardCodeArtifact,
  type BoardTargetAdapter
} from './board-adapter'
import { fontFaceRules, rasterizeUnsupported } from './prototype/assets'
import { createRenderContext, escapeHTML, type RenderContext } from './prototype/context'
import {
  containerDeclarations,
  isResponsiveScreen,
  responsiveScreenDeclarations
} from './prototype/layout'
import { childrenHTML } from './prototype/nodes'
import { imageRules, paintNode } from './prototype/paint'

export interface BoardHTMLArtifact extends BoardCodeArtifact {
  target: 'html-css'
  html: string
  /** A self-contained runtime containing every visible preview frame. */
  presentationHtml: string
}

/** The board's own paint belongs to the stage: a dark screen must not turn white. */
function boardParts(context: RenderContext, board: SceneNode) {
  const paint = paintNode(context, board)
  const style = ['background:#fff', ...containerDeclarations(board), ...paint.declarations]
  return {
    className: paint.className ?? '',
    style: style.join(';'),
    fluidStyle: isResponsiveScreen(context.graph, board)
      ? [...style, ...responsiveScreenDeclarations(context.graph, board)].join(';')
      : null,
    body: `${paint.layer}${childrenHTML(context, board)}`
  }
}

function boardHTML(context: RenderContext, board: SceneNode, fontRules: string): string {
  const width = Math.max(1, Math.round(board.width))
  const height = Math.max(1, Math.round(board.height))
  const { className, style, body } = boardParts(context, board)
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${fontRules}${runtimeStyles()}${imageRules(context)}</style></head><body><main class="op-stage ${className}" data-open-pencil-board="${escapeHTML(board.id)}" style="width:${width}px;height:${height}px;${escapeHTML(style)}">${body}</main><script>${singleBoardRuntime()}</script></body></html>`
}

function runtimeStyles(): string {
  return `*,*::before,*::after{box-sizing:border-box}html,body{margin:0;min-width:100%;min-height:100%;background:#fff}body{font-family:system-ui,sans-serif}:where(button,input,select,a){margin:0;padding:0;border:0;background:transparent;font:inherit;color:inherit;text-align:inherit;text-decoration:none}.op-stage{position:relative;overflow:hidden;background:#fff}.op-interactive{cursor:pointer;transition:filter 120ms ease,box-shadow 120ms ease,opacity 120ms ease}.op-interactive:hover{filter:brightness(1.05)}.op-interactive:focus-visible{outline:2px solid #59e5d2;outline-offset:2px}.op-interactive:active{filter:brightness(.96)}.op-interactive[data-active=true]{box-shadow:0 0 0 2px #59e5d2 inset}.op-runtime-status{position:fixed;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap}html{scrollbar-width:none}.op-stage svg{position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none}.op-field{outline:none}.op-field::placeholder{color:inherit;opacity:.65}.op-field:focus-visible{outline:2px solid #59e5d2;outline-offset:2px}.op-presentation{min-height:100vh}.op-frame-host{position:relative;margin:0 auto}.op-overlay-backdrop{position:fixed;z-index:20;inset:0;display:grid;place-items:center;overflow:auto;padding:32px;background:#0009}.op-overlay-dialog{position:relative;max-width:100%;max-height:100%;overflow:auto;box-shadow:0 24px 80px #0008}.op-overlay-close{position:sticky;z-index:1;top:8px;float:right;width:32px;height:32px;margin:8px -40px 0 8px;border:0;border-radius:50%;background:#fff;color:#242424;font:inherit;font-size:22px;cursor:pointer}.op-client-toolbar{position:fixed;z-index:10;top:20px;left:50%;display:flex;align-items:center;gap:6px;transform:translateX(-50%);padding:6px;border:1px solid #ffffff1f;border-radius:14px;background:#252527f5;box-shadow:0 14px 44px #0000004d;color:#fff}.op-client-toolbar button,.op-client-toolbar select{height:30px;border:0;border-radius:8px;background:transparent;color:inherit;font:inherit;font-size:12px}.op-client-toolbar button{width:30px;cursor:pointer;color:#ffffffad}.op-client-toolbar button:hover{background:#ffffff1a;color:#fff}.op-client-toolbar button:disabled{cursor:not-allowed;opacity:.3}.op-client-toolbar select{max-width:230px;padding:0 26px 0 8px;cursor:pointer;outline:none}.op-client-toolbar option{background:#252527}.op-client-toolbar .op-separator{width:1px;height:18px;background:#ffffff1f}.op-client-toolbar .op-frame-count{min-width:92px;color:#ffffff8c;font-size:11px;text-align:center}.op-client-toolbar[data-embedded=true]{display:none}`
}

function motionRuntimeStyles(): string {
  return `.op-stage[data-open-pencil-transition="dissolve"]{animation:op-dissolve var(--op-motion-duration,0ms) ease both}.op-stage[data-open-pencil-transition="move"]{animation:op-move var(--op-motion-duration,0ms) ease both}.op-variant-motion[data-open-pencil-transition="dissolve"]{animation:op-dissolve var(--op-motion-duration,0ms) ease both}.op-variant-motion[data-open-pencil-transition="move"]{animation:op-move var(--op-motion-duration,0ms) ease both}@keyframes op-dissolve{from{opacity:0}to{opacity:1}}@keyframes op-move{from{opacity:.7;transform:translateY(12px)}to{opacity:1;transform:translateY(0)}}`
}

function singleBoardRuntime(): string {
  return `(function(){var state=new Map();var status=document.createElement('div');status.className='op-runtime-status';status.setAttribute('aria-live','polite');document.body.append(status);var key=function(node){return node.getAttribute('data-open-pencil-node')||node.getAttribute('aria-label')||''};var label=function(node){return node.getAttribute('aria-label')||'Action'};var announce=function(message){status.textContent=message};var remember=function(node){var id=key(node);if(!id)return;if(node.hasAttribute('aria-pressed'))state.set(id,node.getAttribute('aria-pressed'));else if('value' in node)state.set(id,node.value)};var restore=function(root){root.querySelectorAll('[data-open-pencil-interactive]').forEach(function(node){var value=state.get(key(node));if(value===undefined)return;if(node.hasAttribute('aria-pressed')){node.setAttribute('aria-pressed',value);node.dataset.active=value==='true'}else if('value' in node)node.value=value})};document.addEventListener('input',function(event){var target=event.target;if(!target||!target.matches||!target.matches('[data-open-pencil-interactive]'))return;remember(target)});document.addEventListener('change',function(event){var target=event.target;if(!target||!target.matches||!target.matches('[data-open-pencil-interactive]'))return;remember(target);announce(label(target)+' sélectionné')});document.addEventListener('click',function(event){var target=event.target;if(!target||!target.closest)return;target=target.closest('[data-open-pencil-interactive]');if(!target)return;if(target.matches('a'))event.preventDefault();var kind=target.getAttribute('data-open-pencil-interactive');if(kind==='toggle'){var pressed=target.getAttribute('aria-pressed')==='true';target.setAttribute('aria-pressed',String(!pressed));target.dataset.active=String(!pressed);remember(target);announce(label(target)+(pressed?' désactivé':' activé'));return}target.dataset.active='true';announce(label(target)+' activé');window.setTimeout(function(){target.dataset.active='false'},180)});restore(document)})();`
}

type PresentationFrame = {
  id: string
  name: string
  pageName: string
  width: number
  height: number
  body: string
  stageClass: string
  stageStyle: string
  /** Set when the screen reflows with the window instead of being scaled to it. */
  fluidStyle: string | null
  sourceNodeIds: string[]
  interactiveRoot: boolean
  variantMarkup?: Record<string, Record<string, string>>
}

function safeJSON(value: unknown): string {
  return JSON.stringify(value).replaceAll('<', '\\u003c')
}

function presentationHTML(
  frames: PresentationFrame[],
  screenModel: ScreenModel,
  initialFrameId: string,
  initialScreenId: string | null,
  diagnostics: string[],
  assetRules: string
): string {
  const manifest = safeJSON(frames)
  const screens = safeJSON(screenModel)
  const initialId = safeJSON(initialFrameId)
  const screenId = safeJSON(initialScreenId)
  const runtimeDiagnostics = safeJSON(diagnostics)
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${runtimeStyles()}${motionRuntimeStyles()}${assetRules}</style></head><body><main class="op-presentation" data-open-pencil-presentation="true"><div id="open-pencil-frame-host" class="op-frame-host"></div><nav class="op-client-toolbar" aria-label="Navigation de la présentation"><button id="open-pencil-prev" type="button" aria-label="Interface précédente">‹</button><select id="open-pencil-frame-select" aria-label="Interface"><option>Chargement…</option></select><span class="op-frame-count" id="open-pencil-frame-count"></span><button id="open-pencil-next" type="button" aria-label="Interface suivante">›</button></nav></main><script>(${presentationRuntime.toString()})(${manifest},${screens},${initialId},${screenId},${runtimeDiagnostics});</script></body></html>`
}

// oxlint-disable max-lines -- serialized as a standalone script to keep the exported artifact self-contained.
// oxlint-disable complexity -- one closed-over function keeps the standalone runtime serializable.
function presentationRuntime(
  frames: PresentationFrame[],
  screenModel: ScreenModel,
  initialFrameId: string,
  initialScreenId: string | null,
  diagnostics: string[]
): void {
  const escapeHTML = (value: string) =>
    value
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
  const host = document.getElementById('open-pencil-frame-host')
  const select = document.getElementById('open-pencil-frame-select') as HTMLSelectElement | null
  const count = document.getElementById('open-pencil-frame-count')
  const previous = document.getElementById('open-pencil-prev') as HTMLButtonElement | null
  const next = document.getElementById('open-pencil-next') as HTMLButtonElement | null
  if (!host || !select || !count || !previous || !next) return
  const frameHost = host
  const frameSelect = select
  const frameCount = count
  const previousButton = previous
  const nextButton = next
  const controlState = new Map<string, string>()
  const status = document.createElement('div')
  status.className = 'op-runtime-status'
  status.setAttribute('aria-live', 'polite')
  document.body.append(status)

  const embedded = window.self !== window.top
  // A prototype that declares its own navigation is shown as the app itself, without a toolbar.
  if (embedded || screenModel.interactions.length > 0)
    select.closest('.op-client-toolbar')?.setAttribute('data-embedded', 'true')
  const frameById = new Map(frames.map((frame) => [frame.id, frame]))
  const screenById = new Map(screenModel.screens.map((screen) => [screen.id, screen]))
  const frameByScreenId = new Map<string, PresentationFrame>()
  const statesByScreenId = new Map(
    screenModel.screens.map((screen) => [
      screen.id,
      new Map(screen.states.map((state) => [state.id, state]))
    ])
  )
  const screenIdByFrameId = new Map<string, string>()
  for (const screen of screenModel.screens) {
    const candidates = screen.defaultFrameId
      ? [
          screen.defaultFrameId,
          ...frames
            .map((frame) => frame.id)
            .filter((id) => screen.frameIds.includes(id) && id !== screen.defaultFrameId)
        ]
      : frames.map((frame) => frame.id).filter((id) => screen.frameIds.includes(id))
    const targetFrame = candidates.map((id) => frameById.get(id)).find((item) => item !== undefined)
    if (targetFrame) frameByScreenId.set(screen.id, targetFrame)
    for (const frameId of screen.frameIds) {
      if (!screenIdByFrameId.has(frameId)) screenIdByFrameId.set(frameId, screen.id)
    }
  }
  const interactionsBySource = new Map<string, ScreenModel['interactions']>()
  for (const interaction of screenModel.interactions) {
    const existing = interactionsBySource.get(interaction.sourceNodeId) ?? []
    interactionsBySource.set(interaction.sourceNodeId, [...existing, interaction])
  }
  const stateKey = (node: HTMLElement) =>
    node.getAttribute('data-open-pencil-node') ?? node.getAttribute('aria-label') ?? ''
  const label = (node: HTMLElement) => node.getAttribute('aria-label') ?? 'Action'
  const announce = (message: string) => {
    status.textContent = message
  }
  if (diagnostics.length > 0) announce(`Diagnostic prototype : ${diagnostics.join(' ')}`)
  const remember = (node: HTMLElement) => {
    const key = stateKey(node)
    if (!key) return
    if (node.hasAttribute('aria-pressed'))
      controlState.set(key, node.getAttribute('aria-pressed') ?? 'false')
    else if ('value' in node)
      controlState.set(key, String((node as HTMLInputElement | HTMLSelectElement).value))
  }
  const restore = (root: ParentNode) => {
    root.querySelectorAll<HTMLElement>('[data-open-pencil-interactive]').forEach((node) => {
      const value = controlState.get(stateKey(node))
      if (value === undefined) return
      if (node.hasAttribute('aria-pressed')) {
        node.setAttribute('aria-pressed', value)
        node.dataset.active = String(value === 'true')
      } else if ('value' in node) {
        ;(node as HTMLInputElement | HTMLSelectElement).value = value
      }
    })
  }
  let activeId = frameById.has(initialFrameId) ? initialFrameId : (frames[0]?.id ?? '')
  let activeScreenId = initialScreenId
  let activeStateId: string | null = null
  let overlays: string[] = []
  let activeVariants: Record<string, string> = {}
  type HistoryEntry = {
    frameId: string
    screenId: string | null
    stateId: string | null
    overlays: string[]
    variants: Record<string, string>
  }
  let historyEntries: HistoryEntry[] = []
  let historyIndex = -1

  function getDepth(node: HTMLElement): number {
    let depth = 0
    let parent = node.parentElement
    while (parent && parent !== frameHost) {
      depth += 1
      parent = parent.parentElement
    }
    return depth
  }

  frames.forEach((frame, index) => {
    const option = document.createElement('option')
    option.value = frame.id
    option.textContent = `${frame.pageName} · ${frame.name} · ${index + 1}/${frames.length}`
    frameSelect.append(option)
  })

  function notifyParent(frame: PresentationFrame) {
    if (embedded)
      window.parent.postMessage({ type: 'open-pencil-preview-frame', frameId: frame.id }, '*')
  }

  /** Overlays keep their designed size; only a screen itself follows the window. */
  function stageMarkup(frame: PresentationFrame, motion?: ScreenTransitionIntent, fluid = false) {
    const preset =
      motion && ['instant', 'dissolve', 'move'].includes(motion.preset) ? motion.preset : 'instant'
    const duration =
      motion && Number.isFinite(motion.durationMs)
        ? Math.max(0, Math.min(10000, motion.durationMs))
        : 0
    const interactive = frame.interactiveRoot
      ? ` op-interactive" data-open-pencil-interactive="button" aria-label="${escapeHTML(frame.name)}" tabindex="0`
      : ''
    const fluidStyle = fluid ? frame.fluidStyle : null
    const size = fluidStyle
      ? escapeHTML(fluidStyle)
      : `width:${Math.max(1, Math.round(frame.width))}px;height:${Math.max(1, Math.round(frame.height))}px;${escapeHTML(frame.stageStyle)}`
    return `<main class="op-stage ${frame.stageClass}${interactive}" data-open-pencil-board="${escapeHTML(frame.id)}" data-open-pencil-node="${escapeHTML(frame.id)}" data-open-pencil-transition="${preset}" style="--op-motion-duration:${duration}ms;${size}">${frame.body}</main>`
  }

  /** Wide screens fill the window like a web page; narrow ones keep their size and are centered. */
  /** A Screen designed at several widths shows the one closest to the window's. */
  function frameForWindow(screenId: string | null): PresentationFrame | undefined {
    const fallback = screenId ? frameByScreenId.get(screenId) : undefined
    const screen = screenId ? screenById.get(screenId) : undefined
    if (!screen || !fallback) return fallback
    const stateFrames = new Set(screen.states.map((state) => state.frameId))
    const distance = (frame: PresentationFrame) =>
      Math.abs(Math.log((document.documentElement.clientWidth || frame.width) / frame.width))
    return screen.frameIds
      .map((id) => frameById.get(id))
      .filter((frame): frame is PresentationFrame => !!frame && !stateFrames.has(frame.id))
      .reduce((best, frame) => (distance(frame) < distance(best) - 0.001 ? frame : best), fallback)
  }

  function onResize() {
    const frame = activeStateId ? undefined : frameForWindow(activeScreenId)
    if (frame && frame.id !== activeId) {
      renderState({
        frameId: frame.id,
        screenId: activeScreenId,
        overlays,
        variants: activeVariants
      })
      return
    }
    fitStage()
  }

  function fitStage() {
    const frame = frameById.get(activeId)
    if (!frame) return
    const available = document.documentElement.clientWidth || frame.width
    if (frame.fluidStyle) {
      frameHost.style.width = '100%'
      document.body.style.background =
        frameHost.querySelector<HTMLElement>('.op-stage')?.style.backgroundColor ?? '#fff'
      return
    }
    const ratio = available / frame.width
    const scale = frame.width >= 1024 ? ratio : Math.min(1, ratio)
    frameHost.style.width = `${frame.width * scale}px`
    frameHost.querySelectorAll<HTMLElement>('.op-stage').forEach((stage) => {
      stage.style.zoom = String(scale)
    })
    const narrow = frame.width * scale < available - 1
    const stage = frameHost.querySelector<HTMLElement>('.op-stage')
    document.body.style.background = narrow ? '#111' : (stage?.style.backgroundColor ?? '#fff')
  }

  function renderState(
    next: {
      frameId: string
      screenId: string | null
      stateId?: string | null
      overlays: string[]
      variants?: Record<string, string>
    },
    push = false,
    motion?: ScreenTransitionIntent,
    variantMotion?: { instanceId: string; motion?: ScreenTransitionIntent }
  ) {
    const frame = frameById.get(next.frameId)
    if (!frame) return
    const screenChanged = frame.id !== activeId
    activeId = frame.id
    activeScreenId = next.screenId
    activeStateId = next.stateId ?? null
    overlays = [...next.overlays]
    activeVariants = { ...next.variants }
    const stage = stageMarkup(frame, variantMotion ? undefined : motion, true)
    const overlayHTML = overlays
      .map((screenId) => {
        const overlayFrame = frameByScreenId.get(screenId)
        if (!overlayFrame) return ''
        return `<div class="op-overlay-backdrop" data-open-pencil-overlay-backdrop="true"><section class="op-overlay-dialog" role="dialog" aria-modal="true" aria-label="${escapeHTML(overlayFrame.name)}"><button class="op-overlay-close" type="button" data-open-pencil-close-overlay="true" aria-label="Fermer">×</button>${stageMarkup(overlayFrame, motion)}</section></div>`
      })
      .join('')
    frameHost.innerHTML = `${stage}${overlayHTML}`
    const variantEntries = Object.entries(activeVariants)
      .map(([instanceId, variantId]) => {
        const instance = Array.from(
          frameHost.querySelectorAll<HTMLElement>('[data-open-pencil-instance]')
        ).find((node) => node.dataset.openPencilNode === instanceId)
        return { instanceId, variantId, instance, depth: instance ? getDepth(instance) : -1 }
      })
      .filter((entry) => entry.instance && entry.depth >= 0)
      .sort((a, b) => a.depth - b.depth)
    for (const { instanceId, variantId, instance } of variantEntries) {
      const markup = frame.variantMarkup?.[instanceId]?.[variantId]
      if (markup !== undefined && instance) instance.innerHTML = markup
    }
    if (variantMotion?.motion) {
      const motionInstance = variantEntries.find(
        (entry) => entry.instanceId === variantMotion.instanceId
      )?.instance
      if (motionInstance) {
        const preset = variantMotion.motion.preset
        const duration = Math.max(0, Math.min(10000, variantMotion.motion.durationMs))
        motionInstance.classList.add('op-variant-motion')
        motionInstance.dataset.openPencilTransition = preset
        motionInstance.style.setProperty('--op-motion-duration', `${duration}ms`)
      }
    }
    restore(frameHost)
    fitStage()
    // Like a page load: a new screen starts at its top.
    if (screenChanged) window.scrollTo(0, 0)
    frameSelect.value = frame.id
    const index = frames.findIndex((candidate) => candidate.id === frame.id)
    frameCount.textContent = `${index + 1} / ${frames.length}`
    previousButton.disabled = index <= 0
    nextButton.disabled = index === -1 || index >= frames.length - 1
    if (push) {
      historyEntries = historyEntries.slice(0, historyIndex + 1)
      historyEntries.push({
        frameId: frame.id,
        screenId: activeScreenId,
        stateId: activeStateId,
        overlays: [...overlays],
        variants: { ...activeVariants }
      })
      historyIndex = historyEntries.length - 1
      window.history.pushState({ openPencilPresentationIndex: historyIndex }, '')
    }
    notifyParent(frame)
  }

  function renderFrame(
    frameId: string,
    push = false,
    motion?: ScreenTransitionIntent,
    replaceCurrentHistory = false
  ) {
    renderState(
      {
        frameId,
        screenId: screenIdByFrameId.get(frameId) ?? null,
        stateId: null,
        overlays: [],
        variants: {}
      },
      push,
      motion
    )
    if (replaceCurrentHistory && !push && historyIndex >= 0 && frameById.has(frameId)) {
      historyEntries[historyIndex] = {
        frameId,
        screenId: screenIdByFrameId.get(frameId) ?? null,
        stateId: null,
        overlays: [],
        variants: {}
      }
      window.history.replaceState({ openPencilPresentationIndex: historyIndex }, '')
    }
  }

  function commitState(nextState: HistoryEntry, motion?: ScreenTransitionIntent) {
    historyEntries = historyEntries.slice(0, historyIndex + 1)
    historyEntries.push(nextState)
    historyIndex = historyEntries.length - 1
    window.history.pushState({ openPencilPresentationIndex: historyIndex }, '')
    renderState(nextState, false, motion)
  }

  function pushScreen(screenId: string, openOverlay = false, motion?: ScreenTransitionIntent) {
    const screen = screenById.get(screenId)
    const frame = openOverlay ? frameByScreenId.get(screenId) : frameForWindow(screenId)
    if (!screen || !frame) {
      announce(`Écran non disponible : ${screenId}`)
      return
    }
    const nextState = openOverlay
      ? {
          frameId: activeId,
          screenId: activeScreenId,
          stateId: activeStateId,
          overlays: [...overlays, screenId],
          variants: { ...activeVariants }
        }
      : { frameId: frame.id, screenId, stateId: null, overlays: [], variants: {} }
    commitState(nextState, motion)
    announce(openOverlay ? `Ouverture de la fenêtre ${screen.name}` : `Ouverture de ${screen.name}`)
  }

  function pushScreenState(screenId: string, stateId: string, motion?: ScreenTransitionIntent) {
    const screen = screenById.get(screenId)
    const state = statesByScreenId.get(screenId)?.get(stateId)
    const stateFrame =
      state?.frameId && screen?.frameIds.includes(state.frameId)
        ? frameById.get(state.frameId)
        : undefined
    const frame = stateFrame ?? frameByScreenId.get(screenId)
    if (!screen || !state || !frame) {
      announce(`État d’écran non disponible : ${stateId}`)
      return
    }
    const nextState = { frameId: frame.id, screenId, stateId, overlays: [], variants: {} }
    commitState(nextState, motion)
    announce(
      state.frameId && !stateFrame
        ? `Frame d’état indisponible; frame par défaut affichée pour ${state.name}`
        : `État ${state.name} de ${screen.name}`
    )
  }

  let pendingMotion: ScreenTransitionIntent | undefined
  function back(motion?: ScreenTransitionIntent) {
    if (historyIndex > 0) {
      pendingMotion = motion
      window.history.back()
      return
    }
    if (overlays.length > 0) {
      renderState(
        { frameId: activeId, screenId: activeScreenId, overlays: overlays.slice(0, -1) },
        false,
        motion
      )
      announce('Fermeture de la fenêtre')
      return
    }
    announce('Aucun écran précédent')
  }

  function closeOverlay(motion?: ScreenTransitionIntent) {
    if (overlays.length === 0) {
      announce('Aucune fenêtre à fermer')
      return
    }
    back(motion)
  }

  document.addEventListener('input', (event) => {
    const target = event.target as HTMLElement | null
    if (!target?.matches('[data-open-pencil-interactive]')) return
    remember(target)
  })
  document.addEventListener('change', (event) => {
    const target = event.target as HTMLElement | null
    if (!target?.matches('[data-open-pencil-interactive]')) return
    remember(target)
    announce(`${label(target)} sélectionné`)
  })

  // oxlint-disable-next-line complexity -- the single delegated handler dispatches all V1 actions.
  document.addEventListener('click', (event) => {
    const eventTarget = event.target as Element | null
    const closeButton = eventTarget?.closest('[data-open-pencil-close-overlay]')
    if (closeButton) {
      event.preventDefault()
      closeOverlay()
      return
    }
    const backdrop = eventTarget?.closest('[data-open-pencil-overlay-backdrop]')
    if (backdrop && eventTarget === backdrop) {
      closeOverlay()
      return
    }
    const target = eventTarget?.closest('[data-open-pencil-interactive]') as HTMLElement | null
    if (!target) return
    const sourceId = target.getAttribute('data-open-pencil-node') ?? ''
    const declared = interactionsBySource.get(sourceId)
    if (declared?.length) {
      event.preventDefault()
      if (declared.length > 1) {
        announce(`Plusieurs interactions sont liées à ${label(target)}. La première est exécutée.`)
      }
      const firstInteraction = declared.at(0)
      if (!firstInteraction) return
      const action = firstInteraction.action
      const motion = firstInteraction.motion
      switch (action.type) {
        case 'navigate':
          pushScreen(action.targetScreenId, false, motion)
          return
        case 'setScreenState':
          pushScreenState(action.targetScreenId, action.targetStateId, motion)
          return
        case 'openOverlay':
          pushScreen(action.targetScreenId, true, motion)
          return
        case 'closeOverlay':
          closeOverlay(motion)
          return
        case 'back':
          back(motion)
          return
        case 'setComponentVariant': {
          const frame = frameById.get(activeId)
          const markup =
            frame?.variantMarkup?.[action.componentInstanceId]?.[action.targetVariantId]
          if (!frame || markup === undefined) {
            announce('Variante de composant indisponible dans ce prototype')
            return
          }
          renderState(
            {
              frameId: activeId,
              screenId: activeScreenId,
              stateId: activeStateId,
              overlays: [...overlays],
              variants: { ...activeVariants, [action.componentInstanceId]: action.targetVariantId }
            },
            true,
            undefined,
            { instanceId: action.componentInstanceId, motion }
          )
          announce(`Variante ${action.targetVariantId} affichée`)
          return
        }
        default:
          announce('Action d’interaction non prise en charge')
          return
      }
    }
    const kind = target.getAttribute('data-open-pencil-interactive')
    if (target.matches('a')) event.preventDefault()
    if (kind === 'toggle') {
      const pressed = target.getAttribute('aria-pressed') === 'true'
      target.setAttribute('aria-pressed', String(!pressed))
      target.dataset.active = String(!pressed)
      remember(target)
      announce(
        `${target.getAttribute('aria-label') ?? 'Option'}${pressed ? ' désactivée' : ' activée'}`
      )
      return
    }
    target.dataset.active = 'true'
    announce(`${label(target)} activé`)
    window.setTimeout(() => {
      target.dataset.active = 'false'
    }, 180)
  })
  frameSelect.addEventListener('change', () => renderFrame(frameSelect.value, true))
  previousButton.addEventListener('click', () => {
    const index = frames.findIndex((frame) => frame.id === activeId)
    if (index > 0) renderFrame(frames[index - 1].id, true)
  })
  nextButton.addEventListener('click', () => {
    const index = frames.findIndex((frame) => frame.id === activeId)
    if (index !== -1 && index < frames.length - 1) renderFrame(frames[index + 1].id, true)
  })
  window.addEventListener('popstate', (event) => {
    const index = event.state?.openPencilPresentationIndex
    const entry = typeof index === 'number' ? historyEntries.at(index) : undefined
    if (entry) {
      historyIndex = index
      renderState(entry, false, pendingMotion)
      pendingMotion = undefined
      return
    }
    renderFrame(activeId)
  })
  window.addEventListener('resize', onResize)
  window.addEventListener('message', (event) => {
    if (!embedded || event.source !== window.parent) return
    if (event.data?.type === 'open-pencil-select-frame' && typeof event.data.frameId === 'string') {
      renderFrame(event.data.frameId, false, undefined, true)
    }
  })
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && overlays.length > 0) {
      event.preventDefault()
      closeOverlay()
      return
    }
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement)
      return
    if (event.key === 'ArrowLeft') previousButton.click()
    if (event.key === 'ArrowRight') nextButton.click()
  })
  if (!activeId) {
    announce('Aucune interface disponible pour le prototype')
    return
  }
  activeId = frameForWindow(activeScreenId)?.id ?? activeId
  historyEntries = [
    { frameId: activeId, screenId: activeScreenId, stateId: null, overlays: [], variants: {} }
  ]
  historyIndex = 0
  window.history.replaceState({ openPencilPresentationIndex: 0 }, '')
  const initialEntry = historyEntries.at(0)
  if (initialEntry) renderState(initialEntry)
}

function visibleNodeIds(graph: SceneGraph, node: SceneNode): string[] {
  const ids = [node.id]
  for (const childId of node.childIds) {
    const child = graph.getNode(childId)
    if (child?.visible) ids.push(...visibleNodeIds(graph, child))
  }
  return ids
}

function presentationFrames(context: RenderContext): PresentationFrame[] {
  const { graph } = context
  return graph.getPages().flatMap((page) =>
    getBoardRoots(graph, page.id)
      .filter((frame) => frame.visible)
      .map((frame) => {
        const sourceNodeIds = visibleNodeIds(graph, frame)
        const visibleIds = new Set(sourceNodeIds)
        const variantMarkup: NonNullable<PresentationFrame['variantMarkup']> = {}
        for (const interaction of graph.screenModel.interactions) {
          if (interaction.action.type !== 'setComponentVariant') continue
          if (!visibleIds.has(interaction.action.componentInstanceId)) continue
          const component = graph.getNode(interaction.action.targetVariantId)
          if (component?.type !== 'COMPONENT') continue
          const byVariant = (variantMarkup[interaction.action.componentInstanceId] ??= {})
          byVariant[component.id] =
            `${paintNode(context, component).layer}${childrenHTML(context, component)}`
        }
        const { className, style, fluidStyle, body } = boardParts(context, frame)
        return {
          id: frame.id,
          name: frame.name,
          pageName: page.name,
          width: Math.max(1, Math.round(frame.width)),
          height: Math.max(1, Math.round(frame.height)),
          body,
          stageClass: className,
          stageStyle: style,
          fluidStyle,
          sourceNodeIds,
          interactiveRoot: context.sources.has(frame.id),
          ...(Object.keys(variantMarkup).length > 0 ? { variantMarkup } : {})
        }
      })
  )
}

export async function generateBoardHTMLArtifact(
  store: EditorStore,
  boardId?: string
): Promise<BoardHTMLArtifact | null> {
  const snapshot = createBoardSnapshot(store, boardId)
  if (!snapshot) return null
  const board = snapshot.graph.getNode(snapshot.boardId)
  if (!board) return null
  const roots = snapshot.graph.getPages().flatMap((page) =>
    getBoardRoots(snapshot.graph, page.id)
      .filter((frame) => frame.visible)
      .map((frame) => ({ pageId: page.id, rootId: frame.id }))
  )
  const rasters = await rasterizeUnsupported(store, roots)
  const fontRules = await fontFaceRules(
    store,
    roots.map((root) => root.rootId)
  )
  const html = boardHTML(createRenderContext(snapshot.graph, new Set(), rasters), board, fontRules)
  const sources = new Set(
    snapshot.graph.screenModel.interactions.map((interaction) => interaction.sourceNodeId)
  )
  const context = createRenderContext(snapshot.graph, sources, rasters)
  const frames = presentationFrames(context)
  const entry = resolveEntryScreen(snapshot.graph.screenModel, snapshot.graph)
  const entryScreen = entry.screen
  let entryCandidates: string[] = []
  if (entryScreen) {
    entryCandidates = entryScreen.defaultFrameId
      ? [
          entryScreen.defaultFrameId,
          ...frames
            .map((frame) => frame.id)
            .filter((id) => entryScreen.frameIds.includes(id) && id !== entryScreen.defaultFrameId)
        ]
      : frames.map((frame) => frame.id).filter((id) => entryScreen.frameIds.includes(id))
  }
  const entryFrame = entryCandidates
    .map((frameId) => frames.find((frame) => frame.id === frameId))
    .find((frame) => frame !== undefined)
  const initialFrameId = entryFrame?.id ?? frames.at(0)?.id ?? board.id
  const initialScreenId = entryFrame ? (entryScreen?.id ?? null) : null
  const renderedNodeIds = new Set(frames.flatMap((frame) => frame.sourceNodeIds))
  const diagnostics = validateScreenModel(snapshot.graph.screenModel, snapshot.graph).map(
    (issue) => issue.message
  )
  for (const screen of snapshot.graph.screenModel.screens) {
    if (!screen.frameIds.some((frameId) => frames.some((frame) => frame.id === frameId))) {
      diagnostics.push(`Aucune frame visible n’est disponible pour l’écran « ${screen.name} ».`)
    }
    for (const state of screen.states) {
      if (state.frameId && !frames.some((frame) => frame.id === state.frameId)) {
        diagnostics.push(
          `La frame de l’état « ${state.name} » du Screen « ${screen.name} » n’est pas visible dans le preview; la frame par défaut sera utilisée.`
        )
      }
    }
  }
  for (const interaction of snapshot.graph.screenModel.interactions) {
    if (!renderedNodeIds.has(interaction.sourceNodeId)) {
      diagnostics.push(
        `La source de l’interaction « ${interaction.id} » n’est pas présente dans le preview.`
      )
    }
  }
  const presentation = presentationHTML(
    frames,
    snapshot.graph.screenModel,
    initialFrameId,
    initialScreenId,
    diagnostics,
    `${fontRules}${imageRules(context)}`
  )
  return {
    target: 'html-css',
    boardId: snapshot.boardId,
    boardName: snapshot.boardName,
    html,
    presentationHtml: presentation,
    content: html,
    mimeType: 'text/html',
    sourceNodeIds: snapshot.sourceNodeIds
  }
}

export const htmlBoardAdapter: BoardTargetAdapter = {
  target: 'html-css',
  label: 'HTML/CSS',
  async generate(snapshot) {
    const board = snapshot.graph.getNode(snapshot.boardId)
    if (!board) throw new Error(`Board "${snapshot.boardId}" no longer exists.`)
    const html = boardHTML(createRenderContext(snapshot.graph), board, '')
    return {
      target: 'html-css',
      boardId: snapshot.boardId,
      boardName: snapshot.boardName,
      content: html,
      mimeType: 'text/html',
      sourceNodeIds: snapshot.sourceNodeIds
    }
  }
}
