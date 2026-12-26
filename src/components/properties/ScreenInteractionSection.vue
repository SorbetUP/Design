<script setup lang="ts">
/* oxlint-disable open-pencil/no-large-property-section-components -- Keep this first inspector slice self-contained for the agreed two-file integration. */
import { computed, ref, watch } from 'vue'

import type {
  InteractionAction,
  AppCodeBinding,
  Screen,
  ScreenInteraction,
  ScreenModel,
  SceneNode,
  ScreenState,
  ScreenTransitionIntent
} from '@open-pencil/scene-graph'
import { useSelectionState } from '@open-pencil/vue'

import { useEditorStore } from '@/app/editor/active-store'
import PanelSection from '@/components/ui/panel/PanelSection.vue'

const store = useEditorStore()
const { selectedNode, selectedCount } = useSelectionState()
const selectedScreenId = ref<string | null>(null)
const screenNameDraft = ref('')
const routeDraft = ref('')
const sourceFileDraft = ref('')
const symbolDraft = ref('')
const stateNameDraft = ref('')
const stateFrameDraft = ref('')
const nodeSourceFileDraft = ref('')
const nodeSymbolDraft = ref('')
const nodeRuntimeSelectorDraft = ref('')

const screenModel = computed(() => {
  void store.state.sceneVersion
  return store.graph.screenModel
})
const hasIncompatibleMetadata = computed(() => {
  void store.state.sceneVersion
  return store.graph.figMetadataHasOpaqueScreenModel
})

const screens = computed(() => screenModel.value.screens)
const selectedScreen = computed(
  () => screens.value.find((screen) => screen.id === selectedScreenId.value) ?? null
)
const rootFrames = computed(() => {
  void store.state.sceneVersion
  const pages = store.graph.getPages()
  return pages.flatMap((page) =>
    store.graph
      .getChildren(page.id)
      .filter((node) => node.type === 'FRAME')
      .map((frame) => ({
        id: frame.id,
        name: frame.name,
        pageName: page.name
      }))
  )
})
const selectedFrame = computed(() => {
  if (selectedCount.value !== 1 || selectedNode.value?.type !== 'FRAME') return null
  return rootFrames.value.find((frame) => frame.id === selectedNode.value?.id) ?? null
})
const frameOwner = computed(() => {
  const frame = selectedFrame.value
  return frame ? (screens.value.find((screen) => screen.frameIds.includes(frame.id)) ?? null) : null
})
const nodeInteractions = computed(() => {
  const nodeId = selectedNode.value?.id
  if (!nodeId) return []
  return screenModel.value.interactions.filter((interaction) => interaction.sourceNodeId === nodeId)
})
const componentInstanceOptions = computed(() => {
  void store.state.sceneVersion
  const source = selectedNode.value
  if (!source) return []
  const options: SceneNode[] = []
  let current: SceneNode | undefined = source
  while (current) {
    if (current.type === 'INSTANCE' && current.componentId) {
      const currentComponentId = current.componentId
      if (
        componentVariantsForInstance(current.id).some(
          (variant) => variant.id !== currentComponentId
        )
      ) {
        options.push(current)
      }
    }
    current = current.parentId ? store.graph.getNode(current.parentId) : undefined
  }
  return options
})
const selectedNodeCodeBinding = computed(() =>
  screenModel.value.codeBindings.find((binding) => binding.designNodeId === selectedNode.value?.id)
)

watch(
  screens,
  (value) => {
    if (!value.some((screen) => screen.id === selectedScreenId.value)) {
      selectedScreenId.value = value[0]?.id ?? null
    }
  },
  { immediate: true }
)
watch(selectedScreen, (screen) => {
  screenNameDraft.value = screen?.name ?? ''
  routeDraft.value = screen?.route ?? ''
  sourceFileDraft.value = screen?.appBinding?.sourceFile ?? ''
  symbolDraft.value = screen?.appBinding?.symbol ?? ''
  stateNameDraft.value = ''
  stateFrameDraft.value = ''
})
watch([selectedNode, selectedNodeCodeBinding], ([, binding]) => {
  nodeSourceFileDraft.value = binding?.sourceFile ?? ''
  nodeSymbolDraft.value = binding?.symbol ?? ''
  nodeRuntimeSelectorDraft.value = binding?.runtimeSelector ?? ''
})

function updateModel(update: (model: ScreenModel) => ScreenModel): void {
  const previous = structuredClone(screenModel.value)
  const next = update(structuredClone(previous))
  if (JSON.stringify(previous) === JSON.stringify(next)) return
  const apply = (model: ScreenModel) => store.graph.setScreenModel(structuredClone(model))
  apply(next)
  store.undo.push({
    label: 'Edit Screens and interactions',
    forward: () => apply(next),
    inverse: () => apply(previous)
  })
}

function updateSelectedNodeCodeBinding(): void {
  const designNodeId = selectedNode.value?.id
  if (!designNodeId) return
  const sourceFile = nodeSourceFileDraft.value.trim()
  const symbol = nodeSymbolDraft.value.trim()
  const runtimeSelector = nodeRuntimeSelectorDraft.value.trim()
  if (!sourceFile && (symbol || runtimeSelector)) {
    nodeSourceFileDraft.value = selectedNodeCodeBinding.value?.sourceFile ?? ''
    return
  }
  updateModel((model) => {
    const withoutCurrent = model.codeBindings.filter(
      (binding) => binding.designNodeId !== designNodeId
    )
    if (!sourceFile) return { ...model, codeBindings: withoutCurrent }
    const binding: AppCodeBinding = {
      designNodeId,
      sourceFile
    }
    if (symbol) binding.symbol = symbol
    if (runtimeSelector) binding.runtimeSelector = runtimeSelector
    return { ...model, codeBindings: [...withoutCurrent, binding] }
  })
}

function resetIncompatibleMetadata(): void {
  store.graph.resetScreenModelMetadataEnvelope()
}

function updateScreen(screenId: string, update: (screen: Screen) => Screen): void {
  updateModel((model) => ({
    ...model,
    screens: model.screens.map((screen) => (screen.id === screenId ? update(screen) : screen))
  }))
}

function createScreen(): void {
  const screen: Screen = {
    id: `screen-${globalThis.crypto.randomUUID()}`,
    name: `Screen ${screens.value.length + 1}`,
    route: null,
    frameIds: [],
    defaultFrameId: null,
    states: []
  }
  updateModel((model) => ({
    ...model,
    entryScreenId: model.entryScreenId ?? screen.id,
    screens: [...model.screens, screen]
  }))
  selectedScreenId.value = screen.id
}

function renameSelectedScreen(): void {
  const screen = selectedScreen.value
  if (!screen) return
  const name = screenNameDraft.value.trim()
  if (!name || name === screen.name) {
    screenNameDraft.value = screen.name
    return
  }
  updateScreen(screen.id, (current) => ({ ...current, name }))
}

function updateSelectedRoute(): void {
  const screen = selectedScreen.value
  if (!screen) return
  const route = routeDraft.value.trim() || null
  if (route === screen.route) return
  updateScreen(screen.id, (current) => ({ ...current, route }))
}

function updateAppBinding(): void {
  const screen = selectedScreen.value
  if (!screen) return
  const sourceFile = sourceFileDraft.value.trim()
  const symbol = symbolDraft.value.trim()
  updateScreen(screen.id, (current) => {
    const appBinding = { ...current.appBinding }
    if (sourceFile) appBinding.sourceFile = sourceFile
    else delete appBinding.sourceFile
    if (symbol) appBinding.symbol = symbol
    else delete appBinding.symbol
    if (!appBinding.route && !appBinding.sourceFile && !appBinding.symbol) {
      return { ...current, appBinding: undefined }
    }
    return { ...current, appBinding }
  })
}

function deleteSelectedScreen(): void {
  const screen = selectedScreen.value
  if (!screen) return
  updateModel((model) => ({
    ...model,
    entryScreenId: model.entryScreenId === screen.id ? null : model.entryScreenId,
    screens: model.screens.filter((candidate) => candidate.id !== screen.id),
    interactions: model.interactions.filter(
      (interaction) =>
        !('targetScreenId' in interaction.action && interaction.action.targetScreenId === screen.id)
    )
  }))
}

function setEntryScreen(screenId: string): void {
  updateModel((model) => ({ ...model, entryScreenId: screenId || null }))
}

function detachFrameFromStates(states: ScreenState[], frameId: string): ScreenState[] {
  return states.map((state) => {
    if (state.frameId !== frameId) return state
    const { frameId: _frameId, ...rest } = state
    return rest
  })
}

function toggleSelectedFrame(): void {
  const screen = selectedScreen.value
  const frame = selectedFrame.value
  if (!screen || !frame) return

  updateModel((model) => {
    const owner = model.screens.find((candidate) => candidate.frameIds.includes(frame.id))
    if (owner?.id === screen.id) {
      return {
        ...model,
        screens: model.screens.map((candidate) =>
          candidate.id === screen.id
            ? {
                ...candidate,
                frameIds: candidate.frameIds.filter((id) => id !== frame.id),
                states: detachFrameFromStates(candidate.states, frame.id),
                defaultFrameId:
                  candidate.defaultFrameId === frame.id ? null : candidate.defaultFrameId
              }
            : candidate
        )
      }
    }

    return {
      ...model,
      screens: model.screens.map((candidate) => {
        const frameIds = candidate.frameIds.filter((id) => id !== frame.id)
        if (candidate.id !== screen.id)
          return frameIds.length === candidate.frameIds.length
            ? candidate
            : {
                ...candidate,
                frameIds,
                states: detachFrameFromStates(candidate.states, frame.id),
                defaultFrameId:
                  candidate.defaultFrameId === frame.id ? null : candidate.defaultFrameId
              }
        return {
          ...candidate,
          frameIds: [...frameIds, frame.id],
          defaultFrameId: candidate.defaultFrameId ?? frame.id
        }
      })
    }
  })
}

function setDefaultFrame(frameId: string): void {
  const screen = selectedScreen.value
  if (!screen) return
  updateScreen(screen.id, (current) => ({
    ...current,
    defaultFrameId: frameId || null
  }))
}

function createScreenState(): void {
  const screen = selectedScreen.value
  if (!screen) return
  const state: ScreenState = {
    id: `screen-state-${globalThis.crypto.randomUUID()}`,
    name: stateNameDraft.value.trim() || `State ${screen.states.length + 1}`,
    ...(screen.frameIds.includes(stateFrameDraft.value) ? { frameId: stateFrameDraft.value } : {})
  }
  updateScreen(screen.id, (current) => ({
    ...current,
    states: [...current.states, state]
  }))
  stateNameDraft.value = ''
  stateFrameDraft.value = ''
}

function renameScreenState(stateId: string, name: string): void {
  const screen = selectedScreen.value
  if (!screen) return
  const trimmed = name.trim()
  if (!trimmed) return
  updateScreen(screen.id, (current) => ({
    ...current,
    states: current.states.map((state) =>
      state.id === stateId ? { ...state, name: trimmed } : state
    )
  }))
}

function setScreenStateFrame(stateId: string, frameId: string): void {
  const screen = selectedScreen.value
  if (!screen) return
  updateScreen(screen.id, (current) => ({
    ...current,
    states: current.states.map((state) => {
      if (state.id !== stateId) return state
      const { frameId: _previousFrameId, ...rest } = state
      return frameId && current.frameIds.includes(frameId) ? { ...rest, frameId } : rest
    })
  }))
}

function deleteScreenState(stateId: string): void {
  const screen = selectedScreen.value
  if (!screen) return
  updateModel((model) => ({
    ...model,
    screens: model.screens.map((current) =>
      current.id === screen.id
        ? { ...current, states: current.states.filter((state) => state.id !== stateId) }
        : current
    ),
    interactions: model.interactions.filter(
      (interaction) =>
        interaction.action.type !== 'setScreenState' ||
        interaction.action.targetStateId !== stateId ||
        interaction.action.targetScreenId !== screen.id
    )
  }))
}

function createInteraction(): void {
  const sourceNodeId = selectedNode.value?.id
  const targetScreenId = screens.value[0]?.id
  if (!sourceNodeId || !targetScreenId || nodeInteractions.value.length > 0) return
  const interaction: ScreenInteraction = {
    id: `interaction-${globalThis.crypto.randomUUID()}`,
    sourceNodeId,
    trigger: { type: 'click' },
    action: { type: 'navigate', targetScreenId }
  }
  updateModel((model) => ({
    ...model,
    interactions: [...model.interactions, interaction]
  }))
}

function deleteInteraction(interactionId: string): void {
  updateModel((model) => ({
    ...model,
    interactions: model.interactions.filter((interaction) => interaction.id !== interactionId)
  }))
}

function updateInteraction(
  interactionId: string,
  update: (interaction: ScreenInteraction) => ScreenInteraction
): void {
  updateModel((model) => ({
    ...model,
    interactions: model.interactions.map((interaction) =>
      interaction.id === interactionId ? update(interaction) : interaction
    )
  }))
}

function componentVariantsForInstance(instanceId: string) {
  const instance = store.graph.getNode(instanceId)
  const component = instance?.componentId ? store.graph.getNode(instance.componentId) : undefined
  const componentSet = component?.parentId ? store.graph.getNode(component.parentId) : undefined
  if (!instance || instance.type !== 'INSTANCE' || componentSet?.type !== 'COMPONENT_SET') return []
  return componentSet.childIds
    .map((id) => store.graph.getNode(id))
    .filter((node): node is SceneNode => node?.type === 'COMPONENT')
}

function setInteractionComponentVariantAction(): InteractionAction | null {
  for (const instance of componentInstanceOptions.value) {
    const target = componentVariantsForInstance(instance.id).find(
      (variant) => variant.id !== instance.componentId
    )
    if (target) {
      return {
        type: 'setComponentVariant',
        componentInstanceId: instance.id,
        targetVariantId: target.id
      }
    }
  }
  return null
}

function setInteractionAction(interactionId: string, type: InteractionAction['type']): void {
  updateInteraction(interactionId, (interaction) => {
    if (type === 'closeOverlay' || type === 'back') return { ...interaction, action: { type } }
    if (type === 'setComponentVariant') {
      const action = setInteractionComponentVariantAction()
      return action ? { ...interaction, action } : interaction
    }
    const previousTarget =
      'targetScreenId' in interaction.action ? interaction.action.targetScreenId : undefined
    const candidates =
      type === 'setScreenState'
        ? screens.value.filter((screen) => screen.states.length > 0)
        : screens.value
    const targetScreenId =
      candidates.find((screen) => screen.id === previousTarget)?.id ?? candidates[0]?.id
    if (!targetScreenId) return interaction
    if (type === 'setScreenState') {
      const screen = candidates.find((candidate) => candidate.id === targetScreenId)
      const targetStateId = screen?.states[0]?.id
      return targetStateId
        ? { ...interaction, action: { type, targetScreenId, targetStateId } }
        : interaction
    }
    return {
      ...interaction,
      action: {
        type,
        targetScreenId
      }
    }
  })
}

function setInteractionComponentInstance(interactionId: string, instanceId: string): void {
  if (!instanceId) return
  const available = componentVariantsForInstance(instanceId).filter(
    (variant) => variant.id !== store.graph.getNode(instanceId)?.componentId
  )
  const target =
    available.find((variant) =>
      nodeInteractions.value.some(
        (interaction) =>
          interaction.id === interactionId &&
          interaction.action.type === 'setComponentVariant' &&
          interaction.action.targetVariantId === variant.id
      )
    ) ?? available[0]
  if (!target) return
  updateInteraction(interactionId, (interaction) => ({
    ...interaction,
    action: {
      type: 'setComponentVariant',
      componentInstanceId: instanceId,
      targetVariantId: target.id
    }
  }))
}

function setInteractionTargetVariant(interactionId: string, targetVariantId: string): void {
  if (!targetVariantId) return
  updateInteraction(interactionId, (interaction) =>
    interaction.action.type === 'setComponentVariant'
      ? { ...interaction, action: { ...interaction.action, targetVariantId } }
      : interaction
  )
}

function targetComponentVariants(action: InteractionAction) {
  return action.type === 'setComponentVariant'
    ? componentVariantsForInstance(action.componentInstanceId).filter(
        (variant) => variant.id !== store.graph.getNode(action.componentInstanceId)?.componentId
      )
    : []
}

function setInteractionTarget(interactionId: string, targetScreenId: string): void {
  if (!targetScreenId) return
  updateInteraction(interactionId, (interaction) => {
    if (!('targetScreenId' in interaction.action)) return interaction
    if (interaction.action.type === 'setScreenState') {
      const targetStateId = screens.value.find((screen) => screen.id === targetScreenId)?.states[0]
        ?.id
      return targetStateId
        ? { ...interaction, action: { type: 'setScreenState', targetScreenId, targetStateId } }
        : interaction
    }
    return {
      ...interaction,
      action: { ...interaction.action, targetScreenId }
    }
  })
}

function setInteractionTargetState(interactionId: string, targetStateId: string): void {
  updateInteraction(interactionId, (interaction) => {
    if (interaction.action.type !== 'setScreenState' || !targetStateId) return interaction
    return { ...interaction, action: { ...interaction.action, targetStateId } }
  })
}

function targetStates(action: InteractionAction): ScreenState[] {
  if (action.type !== 'setScreenState') return []
  return screens.value.find((screen) => screen.id === action.targetScreenId)?.states ?? []
}

function setMotion(interactionId: string, preset: ScreenTransitionIntent['preset'] | ''): void {
  updateInteraction(interactionId, (interaction) => ({
    ...interaction,
    motion: preset
      ? {
          type: 'transition',
          preset,
          durationMs: preset === 'instant' ? 0 : (interaction.motion?.durationMs ?? 250)
        }
      : undefined
  }))
}

function setMotionDuration(interactionId: string, value: string): void {
  const durationMs = Number(value)
  if (!Number.isFinite(durationMs) || durationMs < 0 || durationMs > 10000) return
  updateInteraction(interactionId, (interaction) =>
    interaction.motion
      ? { ...interaction, motion: { ...interaction.motion, durationMs } }
      : interaction
  )
}
</script>

<template>
  <PanelSection label="Screens & interactions">
    <div class="flex flex-col gap-2">
      <button
        v-if="hasIncompatibleMetadata"
        type="button"
        class="self-start rounded border border-border px-2 py-1 text-[10px] text-surface hover:bg-hover"
        @click="resetIncompatibleMetadata"
      >
        Réinitialiser les métadonnées de prototype incompatibles
      </button>
      <div class="flex items-center gap-1.5">
        <label class="sr-only" for="screen-interaction-screen">Screen</label>
        <select
          id="screen-interaction-screen"
          :value="selectedScreenId ?? ''"
          class="h-field min-w-0 flex-1 rounded border border-border bg-panel px-2 text-xs text-surface"
          aria-label="Selected Screen"
          @change="selectedScreenId = ($event.target as HTMLSelectElement).value || null"
        >
          <option value="">No Screen</option>
          <option v-for="screen in screens" :key="screen.id" :value="screen.id">
            {{ screen.name }}{{ screen.route ? ` · ${screen.route}` : '' }}
          </option>
        </select>
        <button
          type="button"
          class="rounded px-2 py-1 text-xs text-surface hover:bg-hover"
          aria-label="Create Screen"
          @click="createScreen"
        >
          +
        </button>
        <button
          type="button"
          class="rounded px-2 py-1 text-xs text-muted hover:bg-hover disabled:opacity-40"
          aria-label="Delete Screen"
          :disabled="!selectedScreen"
          @click="deleteSelectedScreen"
        >
          Delete
        </button>
      </div>

      <template v-if="selectedScreen">
        <label class="flex flex-col gap-1 text-[10px] text-muted">
          Screen name
          <input
            v-model="screenNameDraft"
            class="h-field rounded border border-border bg-panel px-2 text-xs text-surface"
            aria-label="Screen name"
            @change="renameSelectedScreen"
          />
        </label>
        <label class="flex flex-col gap-1 text-[10px] text-muted">
          Route (optional)
          <input
            v-model="routeDraft"
            class="h-field rounded border border-border bg-panel px-2 text-xs text-surface"
            aria-label="Screen route"
            placeholder="/dashboard"
            @change="updateSelectedRoute"
          />
        </label>
        <label class="flex items-center gap-2 text-[10px] text-muted">
          Entry Screen
          <input
            type="radio"
            name="entry-screen"
            :checked="screenModel.entryScreenId === selectedScreen.id"
            :aria-label="`Set ${selectedScreen.name} as entry Screen`"
            @change="setEntryScreen(selectedScreen.id)"
          />
        </label>
        <div class="flex flex-col gap-1.5 border-t border-border pt-2">
          <span class="text-[10px] text-muted">Frames</span>
          <p v-if="selectedScreen.frameIds.length" class="text-[10px] text-surface">
            {{
              selectedScreen.frameIds
                .map((id) => rootFrames.find((frame) => frame.id === id)?.name ?? id)
                .join(', ')
            }}
          </p>
          <p v-else class="text-[10px] text-muted">No frames assigned.</p>
          <p v-if="selectedFrame" class="text-[10px] text-muted">
            Selected frame: {{ selectedFrame.pageName }} ·
            {{ selectedFrame.name }}
          </p>
          <p v-else class="text-[10px] text-muted">
            Select a root frame on the canvas to assign it.
          </p>
          <button
            type="button"
            class="self-start rounded border border-border px-2 py-1 text-[10px] text-surface hover:bg-hover disabled:opacity-40"
            :disabled="!selectedFrame"
            @click="toggleSelectedFrame"
          >
            {{
              frameOwner?.id === selectedScreen.id
                ? 'Remove selected frame'
                : frameOwner
                  ? `Move frame from ${frameOwner.name}`
                  : 'Assign selected frame'
            }}
          </button>
          <label class="flex flex-col gap-1 text-[10px] text-muted">
            Default frame
            <select
              :value="selectedScreen.defaultFrameId ?? ''"
              class="h-field rounded border border-border bg-panel px-2 text-xs text-surface disabled:opacity-40"
              aria-label="Default frame"
              :disabled="selectedScreen.frameIds.length === 0"
              @change="setDefaultFrame(($event.target as HTMLSelectElement).value)"
            >
              <option value="">First assigned frame</option>
              <option v-for="frameId in selectedScreen.frameIds" :key="frameId" :value="frameId">
                {{ rootFrames.find((frame) => frame.id === frameId)?.name ?? frameId }}
              </option>
            </select>
          </label>
        </div>
        <div class="flex flex-col gap-1.5 border-t border-border pt-2">
          <span class="text-[10px] text-muted">App binding</span>
          <label class="flex flex-col gap-1 text-[10px] text-muted">
            Source file
            <input
              v-model="sourceFileDraft"
              class="h-field rounded border border-border bg-panel px-2 text-xs text-surface"
              aria-label="Screen source file binding"
              placeholder="src/screens/Dashboard.vue"
              @change="updateAppBinding"
            />
          </label>
          <label class="flex flex-col gap-1 text-[10px] text-muted">
            Source symbol
            <input
              v-model="symbolDraft"
              class="h-field rounded border border-border bg-panel px-2 text-xs text-surface"
              aria-label="Screen source symbol binding"
              placeholder="DashboardScreen"
              @change="updateAppBinding"
            />
          </label>
        </div>
        <div class="flex flex-col gap-1.5 border-t border-border pt-2">
          <span class="text-[10px] text-muted">Screen states</span>
          <div
            v-for="state in selectedScreen.states"
            :key="state.id"
            class="flex items-center gap-1"
          >
            <input
              :value="state.name"
              class="h-field min-w-0 flex-1 rounded border border-border bg-panel px-2 text-xs text-surface"
              :aria-label="`State ${state.name} name`"
              @change="renameScreenState(state.id, ($event.target as HTMLInputElement).value)"
            />
            <select
              :value="state.frameId ?? ''"
              class="h-field max-w-32 rounded border border-border bg-panel px-1 text-[10px] text-surface"
              :aria-label="`Frame for state ${state.name}`"
              @change="setScreenStateFrame(state.id, ($event.target as HTMLSelectElement).value)"
            >
              <option value="">No frame</option>
              <option v-for="frameId in selectedScreen.frameIds" :key="frameId" :value="frameId">
                {{ rootFrames.find((frame) => frame.id === frameId)?.name ?? frameId }}
              </option>
            </select>
            <button
              type="button"
              class="rounded px-1.5 py-0.5 text-[10px] text-muted hover:bg-hover"
              :aria-label="`Delete state ${state.name}`"
              @click="deleteScreenState(state.id)"
            >
              ×
            </button>
          </div>
          <div class="flex items-center gap-1">
            <input
              v-model="stateNameDraft"
              class="h-field min-w-0 flex-1 rounded border border-border bg-panel px-2 text-xs text-surface"
              aria-label="New state name"
              placeholder="Loading"
            />
            <select
              v-model="stateFrameDraft"
              class="h-field max-w-32 rounded border border-border bg-panel px-1 text-[10px] text-surface"
              aria-label="Frame for new state"
            >
              <option value="">No frame</option>
              <option v-for="frameId in selectedScreen.frameIds" :key="frameId" :value="frameId">
                {{ rootFrames.find((frame) => frame.id === frameId)?.name ?? frameId }}
              </option>
            </select>
            <button
              type="button"
              class="rounded px-1.5 py-0.5 text-[10px] text-surface hover:bg-hover"
              aria-label="Add state"
              @click="createScreenState"
            >
              Add
            </button>
          </div>
        </div>
      </template>

      <details class="border-t border-border pt-2" data-test-id="node-code-binding">
        <summary class="cursor-pointer text-[10px] text-muted hover:text-surface">
          Selected node code binding
        </summary>
        <div class="mt-1.5 flex flex-col gap-1.5">
          <p v-if="!selectedNode" class="text-[10px] text-muted">
            Select a node to link its design identity to application source.
          </p>
          <template v-else>
            <label class="flex flex-col gap-1 text-[10px] text-muted">
              Source file
              <input
                v-model="nodeSourceFileDraft"
                class="h-field rounded border border-border bg-panel px-2 text-xs text-surface"
                aria-label="Design node source file binding"
                placeholder="src/components/Sidebar.tsx"
                @change="updateSelectedNodeCodeBinding"
              />
            </label>
            <label class="flex flex-col gap-1 text-[10px] text-muted">
              Source symbol
              <input
                v-model="nodeSymbolDraft"
                class="h-field rounded border border-border bg-panel px-2 text-xs text-surface"
                aria-label="Design node source symbol binding"
                placeholder="Sidebar"
                @change="updateSelectedNodeCodeBinding"
              />
            </label>
            <label class="flex flex-col gap-1 text-[10px] text-muted">
              Runtime selector
              <input
                v-model="nodeRuntimeSelectorDraft"
                class="h-field rounded border border-border bg-panel px-2 text-xs text-surface"
                aria-label="Design node runtime selector binding"
                placeholder='[data-op-node="…"]'
                @change="updateSelectedNodeCodeBinding"
              />
            </label>
          </template>
        </div>
      </details>

      <div class="flex flex-col gap-1.5 border-t border-border pt-2">
        <div class="flex items-center justify-between">
          <span class="text-[10px] text-muted">Selected node interactions</span>
          <button
            type="button"
            class="rounded px-2 py-1 text-[10px] text-surface hover:bg-hover disabled:opacity-40"
            aria-label="Add click interaction"
            :disabled="!selectedNode || screens.length === 0 || nodeInteractions.length > 0"
            @click="createInteraction"
          >
            Add click
          </button>
        </div>
        <p v-if="!selectedNode" class="text-[10px] text-muted">
          Select a node on the canvas to edit its interactions.
        </p>
        <p v-else-if="nodeInteractions.length === 0" class="text-[10px] text-muted">
          No click interactions.
        </p>
        <div
          v-for="interaction in nodeInteractions"
          :key="interaction.id"
          class="flex flex-col gap-1.5 rounded border border-border p-2"
        >
          <div class="flex items-center justify-between">
            <span class="text-[10px] text-surface">On click</span>
            <button
              type="button"
              class="rounded px-1.5 py-0.5 text-[10px] text-muted hover:bg-hover"
              :aria-label="`Delete interaction ${interaction.id}`"
              @click="deleteInteraction(interaction.id)"
            >
              Delete
            </button>
          </div>
          <label class="flex flex-col gap-1 text-[10px] text-muted">
            Action
            <select
              :value="interaction.action.type"
              class="h-field rounded border border-border bg-panel px-2 text-xs text-surface"
              :aria-label="`Action for interaction ${interaction.id}`"
              @change="
                setInteractionAction(
                  interaction.id,
                  ($event.target as HTMLSelectElement).value as InteractionAction['type']
                )
              "
            >
              <option value="navigate">Navigate</option>
              <option
                v-if="screens.some((screen) => screen.states.length > 0)"
                value="setScreenState"
              >
                Change screen state
              </option>
              <option v-if="componentInstanceOptions.length > 0" value="setComponentVariant">
                Change component variant
              </option>
              <option value="openOverlay">Open overlay</option>
              <option value="closeOverlay">Close overlay</option>
              <option value="back">Back</option>
            </select>
          </label>
          <template v-if="interaction.action.type === 'setComponentVariant'">
            <label class="flex flex-col gap-1 text-[10px] text-muted">
              Component instance
              <select
                :value="interaction.action.componentInstanceId"
                class="h-field rounded border border-border bg-panel px-2 text-xs text-surface"
                :aria-label="`Component instance for interaction ${interaction.id}`"
                @change="
                  setInteractionComponentInstance(
                    interaction.id,
                    ($event.target as HTMLSelectElement).value
                  )
                "
              >
                <option
                  v-for="instance in componentInstanceOptions"
                  :key="instance.id"
                  :value="instance.id"
                >
                  {{ instance.name }}
                </option>
              </select>
            </label>
            <label class="flex flex-col gap-1 text-[10px] text-muted">
              Destination variant
              <select
                :value="interaction.action.targetVariantId"
                class="h-field rounded border border-border bg-panel px-2 text-xs text-surface"
                :aria-label="`Destination variant for interaction ${interaction.id}`"
                @change="
                  setInteractionTargetVariant(
                    interaction.id,
                    ($event.target as HTMLSelectElement).value
                  )
                "
              >
                <option
                  v-for="variant in targetComponentVariants(interaction.action)"
                  :key="variant.id"
                  :value="variant.id"
                >
                  {{ variant.name }}
                </option>
              </select>
            </label>
          </template>
          <label
            v-if="
              interaction.action.type === 'navigate' ||
              interaction.action.type === 'openOverlay' ||
              interaction.action.type === 'setScreenState'
            "
            class="flex flex-col gap-1 text-[10px] text-muted"
          >
            Destination Screen
            <select
              :value="interaction.action.targetScreenId"
              class="h-field rounded border border-border bg-panel px-2 text-xs text-surface"
              :aria-label="`Destination for interaction ${interaction.id}`"
              @change="
                setInteractionTarget(interaction.id, ($event.target as HTMLSelectElement).value)
              "
            >
              <option
                v-for="screen in interaction.action.type === 'setScreenState'
                  ? screens.filter((screen) => screen.states.length > 0)
                  : screens"
                :key="screen.id"
                :value="screen.id"
              >
                {{ screen.name }}
              </option>
            </select>
          </label>
          <label
            v-if="interaction.action.type === 'setScreenState'"
            class="flex flex-col gap-1 text-[10px] text-muted"
          >
            Destination state
            <select
              :value="interaction.action.targetStateId"
              class="h-field rounded border border-border bg-panel px-2 text-xs text-surface"
              :aria-label="`Destination state for interaction ${interaction.id}`"
              @change="
                setInteractionTargetState(
                  interaction.id,
                  ($event.target as HTMLSelectElement).value
                )
              "
            >
              <option
                v-for="state in targetStates(interaction.action)"
                :key="state.id"
                :value="state.id"
              >
                {{ state.name }}
              </option>
            </select>
          </label>
          <div class="flex items-end gap-1.5">
            <label class="flex min-w-0 flex-1 flex-col gap-1 text-[10px] text-muted">
              Motion
              <select
                :value="interaction.motion?.preset ?? ''"
                class="h-field rounded border border-border bg-panel px-2 text-xs text-surface"
                :aria-label="`Motion for interaction ${interaction.id}`"
                @change="
                  setMotion(
                    interaction.id,
                    ($event.target as HTMLSelectElement).value as
                      ScreenTransitionIntent['preset'] | ''
                  )
                "
              >
                <option value="">None</option>
                <option value="instant">Instant</option>
                <option value="dissolve">Dissolve</option>
                <option value="move">Move</option>
              </select>
            </label>
            <label
              v-if="interaction.motion"
              class="flex w-24 flex-col gap-1 text-[10px] text-muted"
            >
              Duration (ms)
              <input
                type="number"
                min="0"
                max="10000"
                step="50"
                :value="interaction.motion.durationMs"
                class="h-field rounded border border-border bg-panel px-2 text-xs text-surface"
                :aria-label="`Motion duration for interaction ${interaction.id}`"
                @change="
                  setMotionDuration(interaction.id, ($event.target as HTMLInputElement).value)
                "
              />
            </label>
          </div>
        </div>
      </div>
    </div>
  </PanelSection>
</template>
