<script setup lang="ts">
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuTrigger
} from 'reka-ui'

import { useI18n } from '@open-pencil/vue'

const {
  name,
  metadata,
  previewURL,
  view = 'grid',
  source = 'local',
  badge,
  canRemove = false
} = defineProps<{
  name: string
  metadata: string
  previewURL?: string | null
  view?: 'grid' | 'list'
  source?: 'local' | 'storage' | 'workspace'
  badge?: string
  canRemove?: boolean
}>()

const emit = defineEmits<{ open: []; remove: [] }>()
const { files } = useI18n()
</script>

<template>
  <article
    class="group relative min-w-0 overflow-hidden rounded-xl border border-border bg-panel-secondary transition duration-200 hover:-translate-y-0.5 hover:border-accent/50 hover:shadow-lg hover:shadow-black/10"
    :class="view === 'list' ? 'flex items-center rounded-lg hover:translate-y-0' : ''"
  >
    <button
      type="button"
      class="min-w-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/60"
      :class="
        view === 'list' ? 'flex min-w-0 flex-1 items-center gap-3 px-3 py-2.5' : 'block w-full'
      "
      @click="emit('open')"
    >
      <span
        v-if="view === 'grid'"
        class="relative flex aspect-[1.7] items-center justify-center overflow-hidden border-b border-border bg-panel-field"
      >
        <img
          v-if="previewURL"
          :src="previewURL"
          alt=""
          class="size-full object-cover transition duration-300 group-hover:scale-[1.02]"
        />
        <span
          v-else
          class="flex size-full items-center justify-center bg-[radial-gradient(circle_at_50%_0%,hsl(var(--accent)/.18),transparent_58%)]"
        >
          <icon-lucide-file-image class="size-10 text-muted/35" />
        </span>
        <span
          class="absolute left-2.5 top-2.5 rounded-full border border-white/10 bg-black/55 px-2 py-1 text-[10px] font-medium text-white backdrop-blur"
        >
          {{
            badge ??
            (source === 'storage'
              ? files.storageProject
              : source === 'workspace'
                ? files.workspaceProject
                : files.localProject)
          }}
        </span>
      </span>
      <icon-lucide-file-image v-else class="size-4 shrink-0 text-accent" />
      <span
        class="flex min-w-0 flex-1 flex-col"
        :class="view === 'grid' ? 'gap-0.5 px-3 py-3' : ''"
      >
        <span class="truncate text-xs font-medium text-surface">{{ name }}</span>
        <span class="truncate text-[10px] text-muted">{{ metadata }}</span>
      </span>
    </button>

    <DropdownMenuRoot>
      <DropdownMenuTrigger
        as-child
        class="absolute right-2 top-2 flex size-7 items-center justify-center rounded-md border border-white/10 bg-black/45 text-white/80 opacity-0 backdrop-blur transition hover:bg-black/65 hover:text-white focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 group-hover:opacity-100"
      >
        <button type="button" :aria-label="files.projectActions">
          <icon-lucide-ellipsis class="size-4" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuPortal>
        <DropdownMenuContent
          align="end"
          :side-offset="6"
          class="z-50 min-w-44 rounded-lg border border-border bg-panel p-1.5 shadow-xl"
        >
          <DropdownMenuItem
            class="flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-xs text-surface outline-none data-[highlighted]:bg-hover"
            @select="emit('open')"
          >
            <icon-lucide-folder-open class="size-3.5 text-muted" />
            {{ files.openProject }}
          </DropdownMenuItem>
          <DropdownMenuItem
            v-if="canRemove"
            class="flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-xs text-surface outline-none data-[highlighted]:bg-hover"
            @select="emit('remove')"
          >
            <icon-lucide-eye-off class="size-3.5 text-muted" />
            {{ files.removeFromRecents }}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </DropdownMenuRoot>
  </article>
</template>
