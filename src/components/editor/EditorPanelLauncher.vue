<script setup lang="ts">
import IconFile from '~icons/lucide/file'
import IconGitBranch from '~icons/lucide/git-branch'
import IconImage from '~icons/lucide/image'
import IconLayers3 from '~icons/lucide/layers-3'
import IconPalette from '~icons/lucide/palette'

import Tip from '@/components/ui/overlay/Tip.vue'

export type EditorPanelId = 'layers' | 'brand' | 'pages' | 'images' | 'branches'

const { active, floating = true } = defineProps<{
  active: EditorPanelId | null
  floating?: boolean
}>()
const emit = defineEmits<{ select: [id: EditorPanelId] }>()

const items = [
  { id: 'layers' as const, label: 'Layers', icon: IconLayers3 },
  { id: 'brand' as const, label: 'Brand', icon: IconPalette },
  { id: 'pages' as const, label: 'Pages', icon: IconFile },
  { id: 'images' as const, label: 'Images', icon: IconImage },
  { id: 'branches' as const, label: 'Branches', icon: IconGitBranch }
] as const
</script>

<template>
  <aside
    data-test-id="editor-panel-launcher"
    aria-label="Editor panels"
    :class="
      floating
        ? 'absolute left-3 top-1/2 z-30 flex -translate-y-1/2 flex-col gap-2'
        : 'relative z-30 flex h-full w-14 shrink-0 flex-col items-center bg-[#181818] py-3 text-white/65 md:w-[72px]'
    "
  >
    <div
      :class="floating ? 'flex flex-col gap-2' : 'flex w-full flex-1 flex-col items-center gap-1'"
    >
      <Tip
        v-for="item in items"
        :key="item.id"
        :label="item.label"
        side="right"
        :disabled="!floating"
      >
        <button
          type="button"
          :data-test-id="`editor-panel-${item.id}`"
          :aria-label="item.label"
          :aria-pressed="active === item.id"
          :class="[
            floating
              ? 'grid size-9 place-items-center rounded-full border border-border bg-panel/95 text-muted shadow-lg backdrop-blur transition-[background-color,color,transform] hover:-translate-y-px hover:bg-hover hover:text-surface active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent'
              : 'relative flex h-14 w-12 flex-col items-center justify-center gap-1 rounded-md px-1 text-[10px] leading-none transition-colors duration-150 hover:bg-white/[0.06] hover:text-white md:w-16 md:text-[11px]',
            active === item.id ? (floating ? 'bg-hover text-accent' : 'text-accent') : ''
          ]"
          @click="emit('select', item.id)"
        >
          <component :is="item.icon" :class="floating ? 'size-4' : 'size-5'" />
          <span v-if="!floating" class="max-w-full truncate max-[559px]:hidden">{{
            item.label
          }}</span>
          <span
            v-if="!floating && active === item.id"
            class="absolute right-1 top-1 size-1 rounded-full bg-accent"
            aria-hidden="true"
          />
        </button>
      </Tip>
    </div>
  </aside>
</template>
