<script setup lang="ts">
import CollabAvatarStack from '@/components/CollabPanel/CollabAvatarStack.vue'
import CollabSharePopover from '@/components/CollabPanel/CollabSharePopover.vue'
import { provideCollabPanel } from '@/components/CollabPanel/context'

const { compact = false } = defineProps<{ compact?: boolean }>()

provideCollabPanel()
</script>

<template>
  <div :class="compact ? 'contents' : 'flex w-full items-center justify-end gap-2'">
    <CollabAvatarStack v-if="!compact" />
    <div v-if="!compact" class="flex-1" />
    <CollabSharePopover :compact="compact" />
  </div>
</template>
