<script setup lang="ts">
import { useEventListener } from '@vueuse/core'
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui'
import { computed, ref, watch } from 'vue'

import {
  DEFAULT_OPEN_CODEX_MODELS,
  OPEN_CODEX_PREFERENCES_CHANGED_EVENT,
  OPEN_CODEX_REASONING_OPTIONS,
  formatOpenCodexModelID,
  readOpenCodexPreferences,
  resolveOpenCodexBaseURL,
  writeOpenCodexPreferences,
  type OpenCodexModelOption,
  type OpenCodexReasoningEffort
} from '@/app/ai/chat/opencodex-preferences'
import { designModelProfile, designProviderID } from '@/app/ai/models'

const { compact = false, stretch = false } = defineProps<{
  compact?: boolean
  stretch?: boolean
}>()

const open = ref(false)
const panel = ref<'settings' | 'models'>('settings')
const preferences = ref(readOpenCodexPreferences())
const modelOptions = ref<OpenCodexModelOption[]>([...DEFAULT_OPEN_CODEX_MODELS])
const modelsStatus = ref<'idle' | 'loading' | 'ready' | 'offline'>('idle')
const loadingModels = ref(false)

const isOpenCodex = computed(() => designProviderID.value === 'acp:codex')
const selectedModel = computed(
  () =>
    modelOptions.value.find((model) => model.id === preferences.value.model) ?? {
      id: preferences.value.model,
      label: preferences.value.model,
      supportsReasoning: true,
      reasoningEfforts: OPEN_CODEX_REASONING_OPTIONS.map((option) => option.value)
    }
)
const selectedReasoning = computed(
  () =>
    OPEN_CODEX_REASONING_OPTIONS.find(
      (option) => option.value === preferences.value.reasoningEffort
    ) ?? OPEN_CODEX_REASONING_OPTIONS[2]
)
const reasoningIndex = computed(() =>
  Math.max(
    0,
    OPEN_CODEX_REASONING_OPTIONS.findIndex(
      (option) => option.value === preferences.value.reasoningEffort
    )
  )
)
const modelStatusLabel = computed(() => {
  if (modelsStatus.value === 'ready') return `${modelOptions.value.length} available`
  if (modelsStatus.value === 'loading') return 'Checking gateway…'
  if (modelsStatus.value === 'idle') return 'Not checked yet'
  return 'Offline fallback'
})
function formatModelLabel(model: OpenCodexModelOption): string {
  return model.label || formatOpenCodexModelID(model.id)
}

function isNativeOpenCodexModel(model: OpenCodexModelOption): boolean {
  return !model.id.includes('/') || /^(gpt-|codex[-_])/i.test(model.id)
}

function updatePreferences(patch: {
  model?: string
  reasoningEffort?: OpenCodexReasoningEffort
}): void {
  const next = writeOpenCodexPreferences(patch)
  preferences.value = next
  if (patch.reasoningEffort && designModelProfile.value) {
    designModelProfile.value.reasoningEffort = patch.reasoningEffort
  }
}

function chooseModel(model: OpenCodexModelOption): void {
  if (designModelProfile.value) {
    designModelProfile.value.modelID = model.id
    designModelProfile.value.customModelID = ''
  }
  updatePreferences({ model: model.id })
  panel.value = 'settings'
}

function chooseReasoning(value: OpenCodexReasoningEffort): void {
  updatePreferences({ reasoningEffort: value })
}

function chooseReasoningIndex(event: Event): void {
  const index = Number((event.currentTarget as HTMLInputElement).value)
  const option = OPEN_CODEX_REASONING_OPTIONS[index]
  if (option) chooseReasoning(option.value)
}

function openModels(): void {
  panel.value = 'models'
  open.value = true
  void loadModels()
}

async function loadModels(): Promise<void> {
  if (loadingModels.value) return
  loadingModels.value = true
  modelsStatus.value = 'loading'
  try {
    const baseURL = resolveOpenCodexBaseURL(preferences.value.opencodexBaseUrl)
    const response = await fetch(`${baseURL}/models`, { cache: 'no-store' })
    if (!response.ok) throw new Error(`OpenCodex returned ${response.status}`)
    const payload = (await response.json()) as {
      data?: Array<{ id?: unknown }>
      models?: OpenCodexModelOption[]
    }
    const models = Array.isArray(payload.models)
      ? payload.models
      : (payload.data ?? []).flatMap((model) => {
          if (typeof model.id !== 'string' || !model.id.trim()) return []
          return [
            {
              id: model.id,
              label: model.id,
              supportsReasoning: true,
              reasoningEfforts: OPEN_CODEX_REASONING_OPTIONS.map((option) => option.value)
            }
          ]
        })
    if (models.length === 0) throw new Error('No models')
    modelOptions.value = models.filter(
      (model): model is OpenCodexModelOption =>
        typeof model?.id === 'string' &&
        typeof model?.label === 'string' &&
        isNativeOpenCodexModel(model)
    )
    modelsStatus.value = 'ready'
  } catch {
    modelOptions.value = [...DEFAULT_OPEN_CODEX_MODELS]
    modelsStatus.value = 'offline'
  } finally {
    loadingModels.value = false
  }
}

function syncFromStorage(): void {
  preferences.value = readOpenCodexPreferences()
}

watch(isOpenCodex, (enabled) => {
  if (!enabled) modelsStatus.value = 'idle'
})

watch(open, (isOpen) => {
  if (isOpen && isOpenCodex.value && modelsStatus.value === 'idle') void loadModels()
})

useEventListener(window, OPEN_CODEX_PREFERENCES_CHANGED_EVENT, syncFromStorage)
</script>

<template>
  <PopoverRoot
    v-if="isOpenCodex"
    v-model:open="open"
    :class="stretch ? 'flex min-w-0 flex-1' : undefined"
  >
    <PopoverTrigger as-child>
      <button
        type="button"
        data-test-id="opencodex-model-control"
        aria-label="OpenCodex model and reflection settings"
        :class="[
          'group flex min-w-0 items-center gap-1 rounded-full text-left text-[10px] text-muted transition-colors hover:bg-hover hover:text-surface focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent',
          compact
            ? 'h-7 max-w-[11rem] bg-input/60 px-2'
            : 'h-8 max-w-full border border-border/70 bg-input/70 px-2.5 shadow-sm',
          stretch ? 'w-full' : ''
        ]"
      >
        <span
          v-if="!compact"
          class="flex size-4 shrink-0 items-center justify-center rounded-full bg-accent/15 text-accent"
        >
          <icon-lucide-sparkles class="size-2.5" aria-hidden="true" />
        </span>
        <span class="min-w-0 truncate font-medium text-surface">{{ selectedModel.label }}</span>
        <span class="shrink-0 text-[9px] text-muted">{{ selectedReasoning.shortLabel }}</span>
        <icon-lucide-chevron-down
          class="size-3 shrink-0 text-muted transition-transform group-data-[state=open]:rotate-180"
          aria-hidden="true"
        />
      </button>
    </PopoverTrigger>
    <PopoverPortal>
      <PopoverContent
        data-test-id="opencodex-preferences-popover"
        side="top"
        align="end"
        :side-offset="8"
        class="z-50 w-72 max-w-[calc(100vw-1rem)] rounded-2xl border border-border/70 bg-panel/95 p-2.5 text-surface shadow-2xl backdrop-blur-xl"
      >
        <template v-if="panel === 'models'">
          <div class="flex items-center gap-2 px-1 pb-2">
            <button
              type="button"
              aria-label="Back to OpenCodex preferences"
              class="rounded-full p-1 text-muted transition-colors hover:bg-hover hover:text-surface"
              @click="panel = 'settings'"
            >
              <icon-lucide-arrow-left class="size-4" />
            </button>
            <div class="min-w-0">
              <p class="text-sm font-medium">Select model</p>
              <p class="text-[10px] text-muted">{{ modelStatusLabel }}</p>
            </div>
          </div>
          <div class="max-h-64 space-y-0.5 overflow-y-auto pr-0.5">
            <button
              v-for="model in modelOptions"
              :key="model.id"
              type="button"
              data-test-id="opencodex-model-option"
              :aria-pressed="preferences.model === model.id"
              class="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition-colors hover:bg-hover"
              @click="chooseModel(model)"
            >
              <span class="min-w-0">
                <span class="block truncate text-xs font-medium">{{
                  formatModelLabel(model)
                }}</span>
                <span class="block truncate text-[10px] text-muted">{{
                  formatOpenCodexModelID(model.id)
                }}</span>
              </span>
              <icon-lucide-check
                v-if="preferences.model === model.id"
                class="size-4 shrink-0 text-accent"
              />
            </button>
          </div>
        </template>
        <template v-else>
          <div class="flex items-start justify-between gap-3 px-1">
            <button type="button" class="min-w-0 text-left" @click="openModels">
              <span class="flex min-w-0 items-center gap-1 text-xs font-medium text-surface">
                <span class="truncate">{{ formatOpenCodexModelID(selectedModel.id) }}</span>
                <icon-lucide-chevron-right class="size-3.5 shrink-0 text-muted" />
              </span>
            </button>
            <button
              type="button"
              aria-label="Reset OpenCodex preferences"
              class="rounded-full p-1.5 text-muted transition-colors hover:bg-hover hover:text-surface"
              @click="
                updatePreferences({
                  model: DEFAULT_OPEN_CODEX_MODELS[0]?.id,
                  reasoningEffort: OPEN_CODEX_REASONING_OPTIONS[2]?.value
                })
              "
            >
              <icon-lucide-rotate-ccw class="size-4" />
            </button>
          </div>
          <div class="mt-3 rounded-xl bg-input/55 px-3 py-2.5">
            <div class="mb-2 flex items-center gap-2 text-xs text-muted">
              <icon-lucide-zap class="size-3.5" />
              Reflection effort
            </div>
            <input
              aria-label="Reflection level"
              data-test-id="opencodex-reasoning-slider"
              type="range"
              min="0"
              :max="OPEN_CODEX_REASONING_OPTIONS.length - 1"
              step="1"
              :value="reasoningIndex"
              class="h-2 w-full cursor-pointer appearance-none rounded-full bg-border accent-accent"
              @input="chooseReasoningIndex"
            />
            <div class="mt-1.5 flex justify-between text-[10px] text-muted">
              <span>No reflection</span>
              <span>Ultra</span>
            </div>
          </div>
        </template>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>
