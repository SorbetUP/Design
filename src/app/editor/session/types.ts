import { CANVAS_BG_COLOR_DARK } from '@open-pencil/core/constants'
import { createDefaultEditorState, type EditorState } from '@open-pencil/core/editor'

import type { EditorPreparation } from '@/app/editor/preparation/types'
import type { NodeEditState } from '@/app/editor/vector/types'
import { appPreferences } from '@/app/settings/preferences/store'

export function createInitialAppEditorState(pageId: string): AppEditorState {
  return {
    ...createDefaultEditorState(pageId),
    pageColor: { ...CANVAS_BG_COLOR_DARK },
    snappingPreferences: { ...appPreferences.value.editing.snapping },
    showRulers: true,
    showRemoteCursors: true,
    workspaceMode: 'design',
    activePropertiesPanel: 'design',
    activeRibbonTab: 'panels',
    panelMode: 'design',
    actionToast: null,
    mobileDrawerSnap: 'closed',
    autosaveEnabled: false,
    cursorCanvasX: null,
    cursorCanvasY: null,
    nodeEditState: null,
    renameSelectionOpen: false,
    renameNodeId: null,
    numberFieldFocused: false,
    preparation: null
  }
}

export type AppEditorState = EditorState & {
  showRulers: boolean
  showRemoteCursors: boolean
  workspaceMode: WorkspaceMode
  activePropertiesPanel: PropertiesPanel
  activeRibbonTab: 'panels' | 'code' | 'ai'
  panelMode: 'layers' | 'design'
  actionToast: string | null
  mobileDrawerSnap: 'closed' | 'half' | 'full'
  autosaveEnabled: boolean
  cursorCanvasX: number | null
  cursorCanvasY: number | null
  nodeEditState: NodeEditState | null
  renameSelectionOpen: boolean
  renameNodeId: string | null
  numberFieldFocused: boolean
  preparation: EditorPreparation | null
}

export type WorkspaceMode = 'design' | 'develop'
export type PropertiesPanel = 'design' | 'code' | 'ai' | 'workspace'
