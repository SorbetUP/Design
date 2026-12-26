<script setup lang="ts">
import { computed } from 'vue'

import { ACP_AGENTS } from '@open-pencil/core/constants'
import { useI18n, useSelectionState } from '@open-pencil/vue'

import { MAX_IMAGE_ATTACHMENTS } from '@/app/ai/attachment/image/types'
import type { ReferencedNode } from '@/app/ai/chat/context'
import type { ChatReferenceCandidate } from '@/app/ai/chat/references'
import type { ChatSubmission } from '@/app/ai/chat/submission/types'
import { useAIChat } from '@/app/ai/chat/use'
import { designModelProfile } from '@/app/ai/models'
import { openSettingsDialog } from '@/app/settings/dialog'
import ChatNodePreview from '@/components/chat/ChatNodePreview.vue'
import ChatProfileSelect from '@/components/chat/ChatProfileSelect.vue'
import { useAttachmentDrafts } from '@/components/chat/input/useAttachments'
import OpenCodexPreferences from '@/components/chat/OpenCodexPreferences.vue'
import IconButton from '@/components/ui/button/IconButton.vue'

import ChatComposer from './ChatComposer.vue'

const { providerID, providerDef, modelID, customModelID } = useAIChat()
const { editor, selectedIds } = useSelectionState()
const { ai } = useI18n()

const { status, disabled = false } = defineProps<{
  status: 'ready' | 'submitted' | 'streaming' | 'error'
  disabled?: boolean
}>()

const emit = defineEmits<{
  submit: [submission: ChatSubmission]
  stop: []
  error: [message: string]
}>()

const attachments = useAttachmentDrafts({
  editor,
  selectedIds,
  reportError: (message) => emit('error', message)
})
const {
  images,
  nodes: referencedNodes,
  selectionActive: selectionContextActive,
  openImageDialog,
  addNode,
  addReference,
  mentionCandidates,
  referenceCandidates,
  references,
  removeImage,
  removeNode: removeReferencedNode,
  removeReference,
  toggleSelection: toggleCurrentSelection,
  handlePaste,
  takeSubmission
} = attachments

const isStreaming = computed(() => disabled || status === 'streaming' || status === 'submitted')
const isAgentProvider = computed(
  () => providerID.value.startsWith('acp:') || providerID.value === 'harness:pi'
)
const isOpenCodexProvider = computed(() => providerID.value === 'acp:codex')
const agentName = computed(() => {
  if (providerID.value === 'harness:pi') return 'Pi'
  const agentId = providerID.value.replace('acp:', '')
  return ACP_AGENTS.find((a) => a.id === agentId)?.name ?? agentId
})
const isCustomProvider = computed(
  () => providerID.value === 'openai-compatible' || providerID.value === 'anthropic-compatible'
)
const customModelName = computed(() => customModelID.value.trim())
const usesCustomModel = computed(
  () => !!providerDef.value.supportsCustomModel && !!customModelName.value
)

const selectedModelName = computed(() => {
  if (usesCustomModel.value) return customModelName.value
  if (isCustomProvider.value) return 'No model'
  return providerDef.value.models.find((m) => m.id === modelID.value)?.name ?? modelID.value
})

// The composer switches configured Design-role profiles; raw provider model selection lives in Settings.
const selectedProfileName = computed(
  () => designModelProfile.value?.name ?? selectedModelName.value
)

function handleMentionSelect(node: ReferencedNode): void {
  editor.select([...new Set([...selectedIds.value, node.id])])
  addNode(node.id)
}

function handleReferenceSelect(reference: ChatReferenceCandidate): void {
  addReference(reference.id)
}
</script>

<template>
  <ChatComposer
    :status="status"
    :disabled="disabled"
    :show-settings="!isOpenCodexProvider"
    :mention-options="mentionCandidates"
    :reference-options="referenceCandidates"
    @submit="emit('submit', takeSubmission($event))"
    @stop="emit('stop')"
    @paste="handlePaste"
    @settings="openSettingsDialog('ai')"
    @mention-select="handleMentionSelect"
    @reference-select="handleReferenceSelect"
  >
    <template v-if="images.length || referencedNodes.length || references.length" #attachment>
      <div class="flex flex-wrap gap-1.5">
        <div
          v-for="node in referencedNodes"
          :key="node.id"
          data-slot="chat-context-chip"
          class="flex min-w-0 max-w-full items-center gap-2 rounded-lg border border-border bg-canvas p-1.5 shadow-xs"
        >
          <ChatNodePreview :editor="editor" :node="node" />
          <span class="min-w-0 flex-1 truncate text-[10px] text-surface">
            {{ node.name || node.type }}
          </span>
          <IconButton
            :label="ai.removeNodeContext"
            size="xs"
            @click="removeReferencedNode(node.id)"
          >
            <icon-lucide-x class="size-3" />
          </IconButton>
        </div>
        <div
          v-for="reference in references"
          :key="reference.id"
          data-slot="chat-context-chip"
          class="flex min-w-0 max-w-full items-center gap-2 rounded-lg border border-border bg-canvas p-1.5 shadow-xs"
        >
          <span
            class="flex size-8 shrink-0 items-center justify-center rounded-md bg-input text-xs font-semibold text-accent"
          >
            $
          </span>
          <span class="min-w-0 flex-1 truncate text-[10px] text-surface">
            {{ reference.name }}
          </span>
          <span class="max-w-32 truncate text-[10px] text-muted">{{ reference.detail }}</span>
          <IconButton
            :label="`Remove ${reference.name}`"
            size="xs"
            @click="removeReference(reference.id)"
          >
            <icon-lucide-x class="size-3" />
          </IconButton>
        </div>
        <div
          v-for="(image, index) in images"
          :key="image.previewURL"
          class="flex min-w-0 max-w-full items-center gap-2 rounded-lg border border-border bg-canvas p-1.5 shadow-xs"
        >
          <img
            :src="image.previewURL"
            :alt="image.file.name"
            width="40"
            height="40"
            class="size-10 shrink-0 rounded-md border border-border object-cover"
          />
          <span class="min-w-0 flex-1 truncate text-[10px] text-surface">
            {{ image.file.name }}
          </span>
          <IconButton
            :label="ai.removeImageAttachment({ name: image.file.name })"
            size="xs"
            @click="removeImage(index)"
          >
            <icon-lucide-x class="size-3" />
          </IconButton>
        </div>
      </div>
    </template>
    <template #leading>
      <button
        type="button"
        :aria-label="ai.addSelectionContext"
        :aria-pressed="selectionContextActive"
        :data-state="selectionContextActive ? 'on' : 'off'"
        :disabled="isStreaming"
        data-slot="chat-add-selection-context"
        class="flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs font-medium text-surface transition-colors hover:bg-hover disabled:cursor-not-allowed disabled:opacity-50"
        @click="toggleCurrentSelection"
      >
        <icon-lucide-infinity class="size-4 text-muted" />
        <span>Build</span>
      </button>
    </template>
    <template #actions>
      <IconButton
        :label="ai.attachImages"
        size="sm"
        class="size-9 rounded-full text-muted hover:bg-transparent hover:text-surface"
        :disabled="isStreaming || images.length >= MAX_IMAGE_ATTACHMENTS"
        @click="openImageDialog()"
      >
        <icon-lucide-image class="size-5" />
      </IconButton>
    </template>
    <template #model>
      <div class="flex min-w-0 items-center">
        <template v-if="isOpenCodexProvider">
          <div class="flex min-w-0">
            <OpenCodexPreferences compact />
          </div>
        </template>
        <template v-else-if="isAgentProvider">
          <div class="flex min-w-0 items-center gap-1 px-1.5 text-[10px] text-muted">
            <icon-lucide-bot class="size-3 shrink-0" />
            <span class="truncate">{{ agentName }}</span>
          </div>
        </template>
        <ChatProfileSelect v-else>
          <template #value>
            <span class="min-w-0 truncate">{{ selectedProfileName }}</span>
          </template>
        </ChatProfileSelect>
      </div>
    </template>
  </ChatComposer>
</template>
