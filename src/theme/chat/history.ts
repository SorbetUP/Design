import { tv } from 'tailwind-variants'

export const chatHistoryTheme = tv({
  slots: {
    root: 'shrink-0 border-b border-border',
    header: 'flex h-10 min-w-0 items-center justify-between gap-2 px-3',
    trigger:
      'flex min-w-0 items-center gap-1.5 rounded-md px-1 py-1 text-left text-xs text-surface transition-colors hover:bg-hover disabled:opacity-50',
    title: 'truncate',
    icon: 'size-3.5 shrink-0',
    newChat:
      'flex shrink-0 items-center gap-1.5 rounded-md px-1.5 py-1 text-xs text-muted transition-colors hover:bg-hover hover:text-surface disabled:opacity-50',
    content:
      'z-50 w-80 max-w-[calc(100vw-1rem)] rounded-lg border border-border bg-panel p-2 text-surface shadow-lg',
    input:
      'w-full rounded border border-border bg-input px-2 py-1.5 text-xs outline-none focus:border-accent',
    scope: 'my-2 flex gap-1',
    scopeButton:
      'flex-1 rounded px-2 py-1 text-[11px] text-muted transition-[background-color,color,transform] duration-200 ease-out hover:-translate-y-px hover:bg-hover data-[active=true]:bg-hover data-[active=true]:text-surface',
    list: 'max-h-64 space-y-0.5 overflow-y-auto',
    row: 'flex w-full items-center gap-2 rounded px-2 py-2 text-left transition-[background-color,color,transform] duration-200 ease-out hover:translate-x-0.5 hover:bg-hover focus-visible:outline-accent data-[selected=true]:bg-hover',
    detail: 'block truncate text-[10px] text-muted',
    label: 'block truncate text-xs',
    empty: 'px-2 py-4 text-center text-xs text-muted',
    form: 'space-y-2 border-t border-border p-2',
    actions: 'flex justify-end gap-1',
    confirmation: 'text-xs text-surface'
  }
})
