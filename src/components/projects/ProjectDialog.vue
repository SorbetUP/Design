<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import { useI18n } from '@open-pencil/vue'

import type { ProjectDevice } from '@/app/projects/types'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppDialog from '@/components/ui/dialog/AppDialog.vue'
import AppInput from '@/components/ui/input/AppInput.vue'
import SegmentedControl from '@/components/ui/select/SegmentedControl.vue'

/** Creates a project, or renames one when `renaming` holds its current name. */
const { renaming } = defineProps<{ renaming?: string }>()
const emit = defineEmits<{ submit: [name: string, device: ProjectDevice] }>()
const open = defineModel<boolean>('open', { required: true })

const { projects: messages } = useI18n()
const name = ref('')
const device = ref<string>('web')
const devices = computed(() => [
  { value: 'web', label: messages.value.web },
  { value: 'desktop', label: messages.value.desktop },
  { value: 'tablet', label: messages.value.tablet },
  { value: 'mobile', label: messages.value.mobile }
])
const heading = computed(() =>
  renaming === undefined ? messages.value.newProject : messages.value.rename
)

watch(
  open,
  (isOpen) => {
    if (!isOpen) return
    name.value = renaming ?? ''
    device.value = 'web'
  },
  { immediate: true }
)

function submit(): void {
  emit('submit', name.value.trim() || messages.value.namePlaceholder, device.value as ProjectDevice)
  open.value = false
}
</script>

<template>
  <AppDialog v-model:open="open" :heading="heading" :close-label="messages.cancel" size="sm">
    <form class="space-y-4" @submit.prevent="submit">
      <label class="grid gap-1.5 text-[11px] text-muted">
        {{ messages.name }}
        <AppInput
          v-model="name"
          autofocus
          :placeholder="messages.namePlaceholder"
          data-test-id="project-name"
        />
      </label>
      <div v-if="renaming === undefined" class="grid gap-1.5 text-[11px] text-muted">
        {{ messages.screen }}
        <SegmentedControl v-model="device" :options="devices" :label="messages.screen" />
      </div>
      <div class="flex justify-end gap-2">
        <AppButton color="neutral" variant="ghost" @click="open = false">
          {{ messages.cancel }}
        </AppButton>
        <AppButton type="submit" variant="solid" data-test-id="project-submit">
          {{ renaming === undefined ? messages.create : messages.save }}
        </AppButton>
      </div>
    </form>
  </AppDialog>
</template>
