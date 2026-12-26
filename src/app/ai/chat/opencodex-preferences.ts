import { StorageSerializers, useLocalStorage } from '@vueuse/core'

import { IS_BROWSER } from '@open-pencil/core/constants'

export type OpenCodexReasoningEffort =
  | 'none'
  | 'low'
  | 'medium'
  | 'high'
  | 'xhigh'
  | 'max'
  | 'ultra'

export type OpenCodexModelOption = {
  id: string
  label: string
  supportsReasoning: boolean
  reasoningEfforts: OpenCodexReasoningEffort[]
}

export type OpenCodexPreferences = {
  model: string
  reasoningEffort: OpenCodexReasoningEffort
  opencodexBaseUrl?: string
}

export const OPEN_CODEX_PREFERENCES_KEY = 'onlook.chat.preferences'
export const OPEN_CODEX_BASE_URL_KEY = 'onlook.opencodex.baseUrl'
export const OPEN_CODEX_PREFERENCES_CHANGED_EVENT = 'open-pencil:opencodex-preferences-changed'
export const DEFAULT_OPEN_CODEX_BASE_URL = 'http://127.0.0.1:10100/v1'

export function resolveOpenCodexBaseURL(value?: string): string {
  const configured = value?.trim()
  if (configured) return configured.replace(/\/+$/, '')
  const fromEnv = import.meta.env.VITE_OPENCODEX_BASE_URL?.trim()
  return (fromEnv || DEFAULT_OPEN_CODEX_BASE_URL).replace(/\/+$/, '')
}

const storedPreferences = useLocalStorage<unknown>(OPEN_CODEX_PREFERENCES_KEY, null, {
  serializer: StorageSerializers.object,
  writeDefaults: false
})
const storedBaseURL = useLocalStorage<string | null>(OPEN_CODEX_BASE_URL_KEY, null, {
  serializer: StorageSerializers.string,
  writeDefaults: false
})

export const OPEN_CODEX_REASONING_OPTIONS: ReadonlyArray<{
  value: OpenCodexReasoningEffort
  label: string
  shortLabel: string
}> = [
  { value: 'none', label: 'No reflection', shortLabel: 'None' },
  { value: 'low', label: 'Low reflection', shortLabel: 'Low' },
  { value: 'medium', label: 'Medium reflection', shortLabel: 'Medium' },
  { value: 'high', label: 'High reflection', shortLabel: 'High' },
  { value: 'xhigh', label: 'Xhigh reflection', shortLabel: 'Xhigh' },
  { value: 'max', label: 'Max reflection', shortLabel: 'Max' },
  { value: 'ultra', label: 'Ultra reflection', shortLabel: 'Ultra' }
]

export const DEFAULT_OPEN_CODEX_MODELS: ReadonlyArray<OpenCodexModelOption> = [
  {
    id: 'gpt-5.6-luna',
    label: 'GPT-5.6 Luna',
    supportsReasoning: true,
    reasoningEfforts: OPEN_CODEX_REASONING_OPTIONS.map((option) => option.value)
  },
  {
    id: 'gpt-5.6-sol',
    label: 'GPT-5.6 Sol',
    supportsReasoning: true,
    reasoningEfforts: OPEN_CODEX_REASONING_OPTIONS.map((option) => option.value)
  },
  {
    id: 'gpt-5.6-terra',
    label: 'GPT-5.6 Terra',
    supportsReasoning: true,
    reasoningEfforts: OPEN_CODEX_REASONING_OPTIONS.map((option) => option.value)
  },
  {
    id: 'gpt-5.5',
    label: 'GPT-5.5',
    supportsReasoning: true,
    reasoningEfforts: OPEN_CODEX_REASONING_OPTIONS.map((option) => option.value)
  },
  {
    id: 'gpt-5.4-mini',
    label: 'GPT-5.4 Mini',
    supportsReasoning: true,
    reasoningEfforts: OPEN_CODEX_REASONING_OPTIONS.map((option) => option.value)
  }
]

function isReasoningEffort(value: unknown): value is OpenCodexReasoningEffort {
  return (
    typeof value === 'string' &&
    OPEN_CODEX_REASONING_OPTIONS.some((option) => option.value === value)
  )
}

function isStoredPreferences(value: unknown): value is Partial<OpenCodexPreferences> {
  return typeof value === 'object' && value !== null
}

export function readOpenCodexPreferences(): OpenCodexPreferences {
  const stored = isStoredPreferences(storedPreferences.value) ? storedPreferences.value : null
  return {
    model:
      typeof stored?.model === 'string' && stored.model.trim()
        ? stored.model
        : DEFAULT_OPEN_CODEX_MODELS[0].id,
    reasoningEffort: isReasoningEffort(stored?.reasoningEffort) ? stored.reasoningEffort : 'medium',
    opencodexBaseUrl:
      typeof stored?.opencodexBaseUrl === 'string'
        ? stored.opencodexBaseUrl
        : (storedBaseURL.value ?? undefined)
  }
}

export function writeOpenCodexPreferences(
  patch: Partial<OpenCodexPreferences>
): OpenCodexPreferences {
  const next = { ...readOpenCodexPreferences(), ...patch }
  storedPreferences.value = next
  if (IS_BROWSER) {
    window.dispatchEvent(new Event(OPEN_CODEX_PREFERENCES_CHANGED_EVENT))
  }
  return next
}

export function formatOpenCodexModelID(id: string): string {
  return id.includes('/') ? id : `opencodex/${id}`
}
