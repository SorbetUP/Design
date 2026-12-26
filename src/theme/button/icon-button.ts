export default {
  base: 'flex cursor-pointer items-center justify-center bg-transparent text-muted outline-none transition-[background-color,color,border-color,box-shadow,transform] duration-200 ease-out hover:-translate-y-px hover:bg-hover hover:text-surface active:translate-y-0 active:scale-95 focus-visible:border-panel-focus',
  variants: {
    size: {
      xs: 'size-6 rounded border border-transparent text-sm leading-none',
      sm: 'size-7 rounded-md border border-transparent text-sm leading-none',
      md: 'size-8 rounded-md border border-transparent text-base leading-none'
    },
    active: {
      true: 'border-accent text-accent'
    },
    disabled: {
      true: 'cursor-not-allowed opacity-50 hover:translate-y-0 hover:bg-transparent hover:text-muted active:scale-100'
    }
  },
  defaultVariants: {
    size: 'sm' as const,
    active: false as const,
    disabled: false as const
  }
}
