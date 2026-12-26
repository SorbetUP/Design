export type WorkspaceConnectionMode = 'local' | 'server'
export type WorkspaceReferenceKind = 'interface' | 'image' | 'link' | 'component' | 'file'

export interface OnlookReference {
  id: string
  name: string
  kind: WorkspaceReferenceKind
  url?: string
  dataUrl?: string
  path?: string
  mimeType?: string
  size?: number
  relativePath?: string
  content?: string
  addedAt: string
}

export interface OnlookToken {
  id: string
  name: string
  value: string
  category: 'color' | 'typography' | 'spacing' | 'other'
  graphVariableId?: string
}

export interface OnlookBrandTheme {
  id: string
  name: string
  description: string
  guidance: string
  referenceIds: string[]
  tokens: OnlookToken[]
  createdAt: string
  updatedAt: string
}

export interface OnlookWorkspaceComment {
  id: string
  author: string
  text: string
  createdAt: string
  resolved: boolean
}

export interface OnlookResponsivePreset {
  id: string
  name: string
  width: number
  height: number
  enabled: boolean
}

export interface OnlookWorkspaceSnapshot {
  version: 1
  projectPrompt: string
  connectionMode: WorkspaceConnectionMode
  serverUrl: string
  model: string
  reflection: 'low' | 'medium' | 'high'
  tokens: OnlookToken[]
  responsivePresets: OnlookResponsivePreset[]
  references: OnlookReference[]
  themes: OnlookBrandTheme[]
  activeThemeId: string | null
  comments: OnlookWorkspaceComment[]
  updatedAt: string
}

export const DEFAULT_RESPONSIVE_PRESETS: OnlookResponsivePreset[] = [
  { id: 'desktop', name: 'Desktop', width: 1440, height: 900, enabled: true },
  { id: 'tablet', name: 'Tablet', width: 1024, height: 768, enabled: true },
  { id: 'mobile', name: 'Mobile', width: 390, height: 844, enabled: true }
]

export const DEFAULT_WORKSPACE_SNAPSHOT: OnlookWorkspaceSnapshot = {
  version: 1,
  projectPrompt: '',
  connectionMode: 'local',
  serverUrl: '',
  model: 'codex/gpt-5',
  reflection: 'high',
  tokens: [],
  responsivePresets: DEFAULT_RESPONSIVE_PRESETS,
  references: [],
  themes: [],
  activeThemeId: null,
  comments: [],
  updatedAt: ''
}
