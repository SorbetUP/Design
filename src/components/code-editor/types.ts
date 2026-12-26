import type { CodeSource } from '@/app/code/templates'

export type CodeEditorLanguage =
  | CodeSource
  | 'application-js'
  | 'application-css'
  | 'application-json'
