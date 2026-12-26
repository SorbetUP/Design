<script setup lang="ts">
import OnlookWorkspacePanel from '@/components/OnlookWorkspacePanel.vue'
import SettingsPage from '@/components/settings/layout/SettingsPage.vue'
import SettingsSection from '@/components/settings/layout/SettingsSection.vue'
</script>

<template>
  <SettingsPage>
    <SettingsSection data-test-id="settings-workspace-panel">
      <template #title>Workspace</template>
      <template #description
        >Project context, collaboration, and design references used by the assistant.</template
      >
      <div class="overflow-hidden rounded-lg border border-border bg-panel/40">
        <OnlookWorkspacePanel embedded />
      </div>
    </SettingsSection>
  </SettingsPage>
</template>
