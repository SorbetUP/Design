<script setup lang="ts">
import { useTextareaAutosize } from '@vueuse/core'
import type { ChatStatus } from 'ai'
import { TooltipProvider } from 'reka-ui'
import { computed, nextTick, ref, watch } from 'vue'

import { useI18n } from '@open-pencil/vue'

import type { ReferencedNode } from '@/app/ai/chat/context'
import type { ChatReferenceCandidate } from '@/app/ai/chat/references'
import IconButton from '@/components/ui/button/IconButton.vue'
const {
  status,
  disabled = false,
  showSettings = true,
  mentionOptions = [],
  referenceOptions = []
} = defineProps<{
  status: ChatStatus
  disabled?: boolean
  showSettings?: boolean
  mentionOptions?: readonly ReferencedNode[]
  referenceOptions?: readonly ChatReferenceCandidate[]
}>()
const emit = defineEmits<{
  submit: [text: string]
  stop: []
  settings: []
  paste: [event: ClipboardEvent]
  mentionSelect: [node: ReferencedNode]
  referenceSelect: [reference: ChatReferenceCandidate]
}>()
const { ai } = useI18n()
const textarea = ref<HTMLTextAreaElement>()
const input = ref('')
const caretPosition = ref(0)
const activeSuggestionIndex = ref(0)
const dismissedSuggestionKey = ref<string | null>(null)
const { triggerResize } = useTextareaAutosize({ element: textarea, input, maxHeight: 160 })
const isStreaming = computed(() => disabled || status === 'streaming' || status === 'submitted')

const mentionQuery = computed(() => {
  const beforeCaret = input.value.slice(0, caretPosition.value)
  const match = beforeCaret.match(/(?:^|\s)@([^\n@]*\S)?$/)
  return match?.[1]?.trim() ?? (match ? '' : null)
})
const referenceQuery = computed(() => {
  const beforeCaret = input.value.slice(0, caretPosition.value)
  const match = beforeCaret.match(/(?:^|\s)\$([^\n$]*\S)?$/)
  return match?.[1]?.trim() ?? (match ? '' : null)
})
const mentionResults = computed(() => {
  const query = mentionQuery.value?.toLocaleLowerCase() ?? ''
  return mentionOptions.filter((node) => node.name.toLocaleLowerCase().includes(query)).slice(0, 8)
})
const referenceResults = computed(() => {
  const query = referenceQuery.value?.toLocaleLowerCase() ?? ''
  return referenceOptions
    .filter((reference) => {
      const searchable = `${reference.name} ${reference.detail}`.toLocaleLowerCase()
      return searchable.includes(query)
    })
    .slice(0, 8)
})
const suggestionMode = computed<'frame' | 'reference' | null>(() => {
  if (mentionQuery.value !== null) return 'frame'
  if (referenceQuery.value !== null) return 'reference'
  return null
})
const suggestionQuery = computed(() =>
  suggestionMode.value === 'frame' ? mentionQuery.value : referenceQuery.value
)
const suggestionResults = computed<readonly (ReferencedNode | ChatReferenceCandidate)[]>(() =>
  suggestionMode.value === 'frame' ? mentionResults.value : referenceResults.value
)
const suggestionKey = computed(() =>
  suggestionMode.value && suggestionQuery.value !== null
    ? `${suggestionMode.value}:${suggestionQuery.value}`
    : null
)
const suggestionMenuOpen = computed(
  () =>
    !isStreaming.value &&
    suggestionMode.value !== null &&
    suggestionKey.value !== dismissedSuggestionKey.value &&
    suggestionResults.value.length > 0
)

watch([mentionQuery, referenceQuery], () => {
  if (suggestionKey.value !== dismissedSuggestionKey.value) dismissedSuggestionKey.value = null
  activeSuggestionIndex.value = 0
})

function syncCaret(): void {
  caretPosition.value = textarea.value?.selectionStart ?? input.value.length
}

function selectMention(node: ReferencedNode): void {
  const position = textarea.value?.selectionStart ?? input.value.length
  const beforeCaret = input.value.slice(0, position)
  const match = beforeCaret.match(/(?:^|\s)@([^\n@]*\S)?$/)
  if (!match) return
  const start = beforeCaret.length - match[0].length + (match[0].startsWith(' ') ? 1 : 0)
  const replacement = `@${node.name} `
  input.value = `${input.value.slice(0, start)}${replacement}${input.value.slice(position)}`
  const nextPosition = start + replacement.length
  caretPosition.value = nextPosition
  emit('mentionSelect', node)
  triggerResize()
  nextTick(() => {
    textarea.value?.focus()
    textarea.value?.setSelectionRange(nextPosition, nextPosition)
  })
}

function selectReference(reference: ChatReferenceCandidate): void {
  const position = textarea.value?.selectionStart ?? input.value.length
  const beforeCaret = input.value.slice(0, position)
  const match = beforeCaret.match(/(?:^|\s)\$([^\n$]*\S)?$/)
  if (!match) return
  const start = beforeCaret.length - match[0].length + (match[0].startsWith(' ') ? 1 : 0)
  const replacement = `$${reference.name} `
  input.value = `${input.value.slice(0, start)}${replacement}${input.value.slice(position)}`
  const nextPosition = start + replacement.length
  caretPosition.value = nextPosition
  emit('referenceSelect', reference)
  triggerResize()
  nextTick(() => {
    textarea.value?.focus()
    textarea.value?.setSelectionRange(nextPosition, nextPosition)
  })
}

function selectSuggestion(item: ReferencedNode | ChatReferenceCandidate): void {
  if ('nodeId' in item || 'kind' in item) {
    selectReference(item as ChatReferenceCandidate)
  } else {
    selectMention(item as ReferencedNode)
  }
}

function handleInputKeydown(event: KeyboardEvent) {
  if (suggestionMenuOpen.value) {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      activeSuggestionIndex.value =
        (activeSuggestionIndex.value + 1) % suggestionResults.value.length
      return
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      activeSuggestionIndex.value =
        (activeSuggestionIndex.value - 1 + suggestionResults.value.length) %
        suggestionResults.value.length
      return
    }
    if (event.key === 'Enter' || event.key === 'Tab') {
      event.preventDefault()
      const item = suggestionResults.value[activeSuggestionIndex.value]
      if (item) selectSuggestion(item)
      return
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      dismissedSuggestionKey.value = suggestionKey.value
      return
    }
  }
  if (event.code !== 'Enter' || event.shiftKey || event.isComposing) return
  event.preventDefault()
  const target = event.currentTarget
  if (target instanceof HTMLElement) target.closest('form')?.requestSubmit()
}
function handleSubmit(event: Event) {
  event.preventDefault()
  if (isStreaming.value) return
  const text = input.value.trim()
  if (!text) return
  emit('submit', text)
  input.value = ''
  caretPosition.value = 0
  triggerResize()
}
</script>
<template>
  <TooltipProvider>
    <div class="shrink-0 border-t border-border bg-panel">
      <form class="flex w-full flex-col" @submit="handleSubmit" @paste.stop="emit('paste', $event)">
        <div class="flex w-full flex-col p-2">
          <div v-if="$slots.attachment" class="pb-1">
            <slot name="attachment" />
          </div>

          <div class="relative">
            <div
              v-if="suggestionMenuOpen"
              role="listbox"
              data-test-id="chat-mention-menu"
              class="absolute right-0 bottom-full left-0 z-20 mb-2 max-h-56 overflow-y-auto rounded-xl border border-border bg-panel p-1.5 shadow-lg"
            >
              <div class="px-2 py-1 text-[10px] font-medium uppercase tracking-wide text-muted">
                {{ suggestionMode === 'frame' ? ai.mentionFrame : ai.referenceContext }}
              </div>
              <button
                v-for="(item, index) in suggestionResults"
                :key="item.id"
                type="button"
                role="option"
                :aria-selected="index === activeSuggestionIndex"
                :class="[
                  'flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-xs transition-colors',
                  index === activeSuggestionIndex
                    ? 'bg-hover text-surface'
                    : 'text-muted hover:bg-hover/70'
                ]"
                @mousedown.prevent
                @click="selectSuggestion(item)"
              >
                <span
                  class="flex size-6 shrink-0 items-center justify-center rounded-md bg-input text-accent"
                >
                  {{ suggestionMode === 'frame' ? '@' : '$' }}
                </span>
                <span class="min-w-0 flex-1 truncate">{{ item.name }}</span>
                <span class="shrink-0 text-[10px] text-muted">
                  {{ 'kind' in item ? item.detail : item.detail || item.type }}
                </span>
              </button>
            </div>
            <textarea
              ref="textarea"
              v-model="input"
              data-test-id="chat-input"
              :placeholder="ai.describeChange"
              :disabled="isStreaming"
              rows="3"
              :aria-label="ai.describeChange"
              class="mt-1 block max-h-32 min-h-[4.5rem] w-full resize-none overflow-y-auto rounded-none border-0 bg-transparent p-2 text-xs leading-relaxed text-surface caret-accent outline-none placeholder:text-muted/70 disabled:cursor-not-allowed disabled:opacity-60"
              @input="syncCaret"
              @click="syncCaret"
              @keyup="syncCaret"
              @keydown="handleInputKeydown"
              @copy.stop
              @cut.stop
            />
          </div>
        </div>

        <div class="flex min-w-0 items-center justify-between gap-2 px-2 pt-2 pb-2">
          <div class="flex min-w-0 items-center gap-1.5">
            <slot name="leading" />
            <slot name="model" />
          </div>
          <div class="flex shrink-0 items-center gap-1.5">
            <slot name="actions" />
            <IconButton
              v-if="showSettings"
              :label="ai.providerSettings"
              size="sm"
              class="rounded-full"
              data-test-id="provider-settings-trigger"
              @click="emit('settings')"
            >
              <icon-lucide-settings class="size-3.5" />
            </IconButton>
            <IconButton
              v-if="isStreaming"
              :label="ai.stopGenerating"
              size="sm"
              data-test-id="chat-stop-button"
              class="rounded-full border border-border"
              @click="emit('stop')"
            >
              <icon-lucide-square class="size-3" />
            </IconButton>
            <IconButton
              v-else
              :label="ai.sendMessage"
              size="sm"
              type="submit"
              data-test-id="chat-send-button"
              class="size-9 rounded-full bg-surface text-panel transition-[background-color,color,transform] duration-150 hover:bg-surface/80 hover:text-panel active:scale-95 disabled:bg-hover disabled:text-muted"
              :disabled="!input.trim()"
            >
              <icon-lucide-arrow-right class="size-3.5" />
            </IconButton>
          </div>
        </div>
      </form>
    </div>
  </TooltipProvider>
</template>
