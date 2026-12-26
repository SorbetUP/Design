<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'

import { startTerminalProcess, type TerminalProcess } from '@/app/terminal/runtime'
import Tip from '@/components/ui/overlay/Tip.vue'

export type PreviewLogLevel = 'info' | 'success' | 'warning' | 'error'

export type PreviewLogEntry = {
  id: string
  level: PreviewLogLevel
  message: string
  timestamp: string
}

type TerminalLine = {
  id: string
  stream: 'stdout' | 'stderr' | 'system'
  text: string
}

type TerminalTab = {
  id: string
  title: string
  kind: 'terminal' | 'preview'
  status: 'idle' | 'starting' | 'running' | 'stopped' | 'error'
  input: string
  lines: TerminalLine[]
}

const { entries, closable = true } = defineProps<{
  entries: readonly PreviewLogEntry[]
  closable?: boolean
}>()

const emit = defineEmits<{
  close: []
  clear: []
}>()

let tabSequence = 1
let lineSequence = 1
const tabs = ref<TerminalTab[]>([
  {
    id: 'terminal-1',
    title: 'Terminal 1',
    kind: 'terminal',
    status: 'idle',
    input: '',
    lines: []
  },
  {
    id: 'preview-runtime',
    title: 'Preview',
    kind: 'preview',
    status: 'running',
    input: '',
    lines: []
  }
])
const activeTabId = ref('terminal-1')
const outputRef = ref<HTMLElement | null>(null)
const processes = new Map<string, TerminalProcess>()

const activeTab = computed(
  () => tabs.value.find((tab) => tab.id === activeTabId.value) ?? tabs.value[0]
)
const isPreviewTab = computed(() => activeTab.value?.kind === 'preview')
const previewLines = computed<TerminalLine[]>(() =>
  entries
    .slice()
    .reverse()
    .map((entry) => ({
      id: entry.id,
      stream: entry.level === 'error' ? 'stderr' : 'system',
      text: `[${entry.timestamp}] ${entry.message}`
    }))
)
const visibleLines = computed(() =>
  isPreviewTab.value ? previewLines.value : (activeTab.value?.lines ?? [])
)
function getTab(tabId: string): TerminalTab | undefined {
  return tabs.value.find((tab) => tab.id === tabId)
}

function appendLine(tabId: string, stream: TerminalLine['stream'], text: string): void {
  const tab = getTab(tabId)
  if (!tab || !text) return
  tab.lines.push({ id: `${tabId}-${lineSequence++}`, stream, text })
  if (tab.lines.length > 500) tab.lines.splice(0, tab.lines.length - 500)
}

function addTerminalTab(): void {
  tabSequence += 1
  const tab: TerminalTab = {
    id: `terminal-${tabSequence}`,
    title: `Terminal ${tabSequence}`,
    kind: 'terminal',
    status: 'idle',
    input: '',
    lines: []
  }
  tabs.value.push(tab)
  activeTabId.value = tab.id
}

async function closeTab(tabId: string): Promise<void> {
  const process = processes.get(tabId)
  if (process) {
    await process.kill().catch(() => undefined)
    processes.delete(tabId)
  }
  const index = tabs.value.findIndex((tab) => tab.id === tabId)
  if (index === -1) return
  tabs.value.splice(index, 1)
  if (tabs.value.length === 0) addTerminalTab()
  if (!tabs.value.some((tab) => tab.id === activeTabId.value)) {
    activeTabId.value = tabs.value[Math.max(0, index - 1)]?.id ?? tabs.value[0].id
  }
}

async function ensureProcess(tab: TerminalTab, command: string): Promise<TerminalProcess> {
  const existing = processes.get(tab.id)
  if (existing && tab.status === 'running') {
    appendLine(
      tab.id,
      'system',
      'Un processus est déjà en cours dans cet onglet. Utilisez un nouvel onglet pour une autre commande.'
    )
    throw new Error('Un processus est déjà en cours dans cet onglet.')
  }
  if (existing) processes.delete(tab.id)

  tab.status = 'starting'
  const process = await startTerminalProcess({
    command,
    onOutput(data, stream) {
      appendLine(tab.id, stream, data)
      if (tab.status === 'starting') tab.status = 'running'
    },
    onClose() {
      processes.delete(tab.id)
      if (tab.status !== 'error') tab.status = 'stopped'
    },
    onError(error) {
      tab.status = 'error'
      appendLine(tab.id, 'stderr', error.message)
    }
  })
  processes.set(tab.id, process)
  tab.status = 'running'
  return process
}

async function runCommand(): Promise<void> {
  const tab = activeTab.value
  if (!tab || tab.kind === 'preview') return
  const command = tab.input.trim()
  if (!command) return
  tab.input = ''
  appendLine(tab.id, 'system', `$ ${command}`)
  try {
    await ensureProcess(tab, command)
  } catch (error) {
    tab.status = 'error'
    appendLine(tab.id, 'stderr', error instanceof Error ? error.message : String(error))
  }
}

async function interruptCommand(): Promise<void> {
  const tab = activeTab.value
  const process = tab ? processes.get(tab.id) : undefined
  if (!tab || !process) return
  await process.interrupt().catch(() => undefined)
  appendLine(tab.id, 'system', '^C')
}

function clearActiveOutput(): void {
  if (isPreviewTab.value) {
    emit('clear')
    return
  }
  if (activeTab.value) activeTab.value.lines = []
}

function statusClass(status: TerminalTab['status']): string {
  if (status === 'running') return 'bg-emerald-400'
  if (status === 'error') return 'bg-red-400'
  if (status === 'starting') return 'bg-amber-300'
  return 'bg-white/30'
}

function scrollOutput(): void {
  void nextTick(() => {
    if (outputRef.value) outputRef.value.scrollTop = outputRef.value.scrollHeight
  })
}

watch(visibleLines, scrollOutput, { deep: true })

onBeforeUnmount(async () => {
  for (const process of processes.values()) await process.kill().catch(() => undefined)
  processes.clear()
})
</script>

<template>
  <aside
    data-test-id="preview-terminal-panel"
    class="flex min-w-0 flex-1 flex-col overflow-hidden bg-panel text-surface"
  >
    <header
      class="flex h-12 shrink-0 items-center justify-between border-b border-border bg-panel px-3"
    >
      <div class="flex min-w-0 items-center gap-2">
        <icon-lucide-terminal class="size-4 shrink-0 text-accent" />
        <h2 class="truncate text-xs font-semibold">Terminal</h2>
      </div>
      <div class="flex items-center gap-1">
        <Tip as-child label="Effacer la sortie du terminal">
          <button
            type="button"
            data-test-id="preview-clear-logs"
            aria-label="Effacer la sortie du terminal"
            class="grid size-7 shrink-0 place-items-center rounded-md text-muted transition-colors hover:bg-hover hover:text-surface"
            @click="clearActiveOutput"
          >
            <icon-lucide-trash-2 class="size-3.5" />
          </button>
        </Tip>
        <button
          v-if="closable"
          type="button"
          data-test-id="preview-close-logs"
          aria-label="Masquer le terminal du Preview"
          class="grid size-7 shrink-0 place-items-center rounded-md text-muted transition-colors hover:bg-hover hover:text-surface"
          @click="emit('close')"
        >
          <icon-lucide-x class="size-3.5" />
        </button>
      </div>
    </header>

    <div
      class="flex min-h-0 shrink-0 items-center gap-1 overflow-x-auto border-b border-border bg-panel px-2 py-1.5"
    >
      <button
        v-for="tab in tabs"
        :key="tab.id"
        type="button"
        :data-test-id="`preview-terminal-tab-${tab.id}`"
        :class="[
          'group inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2 text-[10px] transition-colors',
          activeTabId === tab.id
            ? 'bg-hover text-surface'
            : 'text-muted hover:bg-hover/70 hover:text-surface'
        ]"
        @click="activeTabId = tab.id"
      >
        <span v-if="tab.kind === 'preview'" class="size-1.5 rounded-full bg-accent" />
        <span v-else class="size-1.5 rounded-full" :class="statusClass(tab.status)" />
        {{ tab.title }}
        <span
          v-if="tab.kind === 'terminal'"
          class="ml-0.5 grid size-4 place-items-center rounded text-muted hover:bg-hover hover:text-surface"
          :aria-label="`Fermer ${tab.title}`"
          @click.stop="closeTab(tab.id)"
        >
          <icon-lucide-x class="size-2.5" />
        </span>
      </button>
      <Tip as-child label="Nouveau terminal">
        <button
          type="button"
          data-test-id="preview-terminal-new-tab"
          aria-label="Nouveau terminal"
          class="ml-auto grid size-7 shrink-0 place-items-center rounded-md text-muted transition-colors hover:bg-hover hover:text-surface"
          @click="addTerminalTab"
        >
          <icon-lucide-plus class="size-3.5" />
        </button>
      </Tip>
    </div>

    <div class="flex min-h-0 flex-1 flex-col">
      <div
        ref="outputRef"
        class="min-h-0 flex-1 overflow-auto bg-canvas px-3 py-4 font-mono text-[11px] leading-relaxed"
        data-test-id="preview-terminal-output"
      >
        <div
          v-for="line in visibleLines"
          :key="line.id"
          class="whitespace-pre-wrap break-words"
          :class="{
            'text-red-300': line.stream === 'stderr',
            'text-muted': line.stream === 'system',
            'text-surface': line.stream === 'stdout'
          }"
        >
          {{ line.text }}
        </div>
      </div>

      <form
        v-if="!isPreviewTab"
        class="flex items-center gap-2 border-t border-border bg-panel px-3 py-2.5"
        @submit.prevent="runCommand"
      >
        <span class="font-mono text-[11px] text-muted">$</span>
        <input
          v-model="activeTab!.input"
          data-test-id="preview-terminal-input"
          aria-label="Commande du terminal"
          placeholder="Entrer une commande…"
          class="min-w-0 flex-1 rounded-md border border-border bg-panel-field px-2 py-1.5 font-mono text-[10px] text-surface outline-none placeholder:text-muted focus:border-panel-focus"
          @keydown.ctrl.c.prevent="interruptCommand"
        />
        <button
          type="submit"
          aria-label="Exécuter la commande"
          class="grid size-8 shrink-0 place-items-center rounded-full bg-surface text-panel transition-[background-color,color,transform] duration-150 hover:bg-surface/80 active:scale-95 disabled:cursor-not-allowed disabled:bg-hover disabled:text-muted"
          :disabled="!activeTab?.input.trim()"
        >
          <icon-lucide-arrow-right class="size-3.5" />
        </button>
      </form>
    </div>
  </aside>
</template>
