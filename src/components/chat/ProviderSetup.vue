<script setup lang="ts">
import { useI18n } from '@open-pencil/vue'

import { openSettingsDialog } from '@/app/settings/dialog'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppPlaceholder from '@/components/ui/feedback/AppPlaceholder.vue'

const { ai } = useI18n()
</script>

<template>
  <div data-test-id="provider-setup" class="flex min-h-0 flex-1 flex-col">
    <AppPlaceholder
      :label="ai.connectProvider"
      :ui="{
        root: 'flex-1 px-5 py-8',
        content: 'max-w-[15rem]',
        icon: 'mb-4 size-11 border border-border bg-panel-field text-accent',
        label: 'text-xs font-medium text-surface'
      }"
    >
      <template #icon>
        <icon-lucide-sparkles class="size-5" />
      </template>
      <template #action>
        <AppButton
          color="primary"
          variant="solid"
          class="w-full"
          data-test-id="provider-setup-open-settings"
          @click="openSettingsDialog('ai')"
        >
          {{ ai.openProviderSettings }}
        </AppButton>
      </template>
    </AppPlaceholder>

    <div class="shrink-0 border-t border-border bg-panel p-2.5">
      <button
        type="button"
        :aria-label="ai.describeChange"
        class="flex min-h-12 w-full items-center justify-between rounded-xl border border-border bg-input px-3 text-left text-xs text-muted shadow-sm transition-colors hover:border-muted/60 hover:text-surface"
        @click="openSettingsDialog('ai')"
      >
        <span>{{ ai.describeChange }}</span>
        <span class="flex size-7 items-center justify-center rounded-md bg-panel-field text-accent">
          <icon-lucide-settings class="size-3.5" />
        </span>
      </button>
    </div>
  </div>
</template>
