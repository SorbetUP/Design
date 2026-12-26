const splitterTheme = {
  slots: {
    handle:
      'group relative z-10 flex shrink-0 touch-none items-stretch justify-center bg-transparent outline-none focus-visible:ring-1 focus-visible:ring-accent/60',
    divider:
      'pointer-events-none absolute bg-border transition-[background-color,box-shadow] duration-200 group-data-[state=drag]:bg-accent group-data-[state=hover]:bg-accent/70 group-focus-visible:bg-accent group-data-[state=drag]:shadow-[0_0_12px_rgb(89_229_210/0.45)]'
  },
  variants: {
    direction: {
      horizontal: {
        handle: 'w-1 cursor-col-resize',
        divider: 'inset-y-0 left-1/2 w-px -translate-x-1/2'
      },
      vertical: {
        handle: 'h-1 cursor-row-resize',
        divider: 'inset-x-0 top-1/2 h-px -translate-y-1/2'
      }
    }
  }
}

export type SplitterTheme = typeof splitterTheme
export default splitterTheme
