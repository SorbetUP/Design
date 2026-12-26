<script setup lang="ts">
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from 'reka-ui'
import { computed } from 'vue'

import { useI18n } from '@open-pencil/vue'

import { editedLabel } from '@/app/projects/listing'
import { projectPath } from '@/app/projects/repository'
import type { Project } from '@/app/projects/types'
import { menu } from '@/components/ui/menu/menu'

const { project } = defineProps<{ project: Project }>()
const emit = defineEmits<{
  rename: [project: Project]
  duplicate: [project: Project]
  delete: [project: Project]
}>()

const { projects: messages, locale } = useI18n()
const styles = menu({ justify: 'start' })
const edited = computed(() => editedLabel(project.updatedAt, locale.value, messages.value))
</script>

<template>
  <li class="group relative" data-test-id="project-card">
    <RouterLink
      :to="projectPath(project.id)"
      class="block overflow-hidden rounded-lg border border-border bg-panel outline-none transition-colors hover:border-muted/60 focus-visible:border-accent"
    >
      <div class="flex aspect-[16/10] items-center justify-center overflow-hidden bg-canvas p-3">
        <img
          v-if="project.thumbnail"
          :src="project.thumbnail"
          alt=""
          class="max-h-full max-w-full object-contain"
        />
        <icon-lucide-frame v-else class="size-6 text-muted/50" />
      </div>
      <div class="border-t border-border py-2 pr-10 pl-3">
        <h2 class="truncate text-xs font-medium text-surface">{{ project.name }}</h2>
        <p class="mt-0.5 truncate text-[11px] text-muted">{{ edited }}</p>
      </div>
    </RouterLink>
    <DropdownMenuRoot>
      <DropdownMenuTrigger
        class="absolute right-2 bottom-2.5 flex size-7 items-center justify-center rounded text-muted hover:bg-hover hover:text-surface"
        :aria-label="`${messages.more}: ${project.name}`"
        data-test-id="project-menu"
      >
        <icon-lucide-more-horizontal class="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuPortal>
        <DropdownMenuContent
          :class="styles.content()"
          class="min-w-40"
          align="end"
          :side-offset="4"
        >
          <DropdownMenuItem :class="styles.item()" @select="emit('rename', project)">
            <icon-lucide-pencil :class="styles.icon()" /> {{ messages.rename }}
          </DropdownMenuItem>
          <DropdownMenuItem :class="styles.item()" @select="emit('duplicate', project)">
            <icon-lucide-copy :class="styles.icon()" /> {{ messages.duplicate }}
          </DropdownMenuItem>
          <DropdownMenuSeparator :class="styles.separator()" />
          <DropdownMenuItem :class="styles.item()" @select="emit('delete', project)">
            <icon-lucide-trash-2 :class="styles.icon()" /> {{ messages.delete }}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </DropdownMenuRoot>
  </li>
</template>
