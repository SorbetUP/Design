import { IS_BROWSER } from '@open-pencil/core/constants'

const EDITOR_LAYOUT_KEY = 'open-pencil:editor-layout-v2'
const DEFAULT_EDITOR_LAYOUT = [26, 48, 26]
const MIN_PROPERTIES_LAYOUT_SIZE = 22

export function loadEditorLayout(): number[] {
  if (!IS_BROWSER) return DEFAULT_EDITOR_LAYOUT
  try {
    const raw = window.localStorage.getItem(EDITOR_LAYOUT_KEY)
    if (!raw) return DEFAULT_EDITOR_LAYOUT
    const parsed = JSON.parse(raw)
    if (
      !(
        Array.isArray(parsed) &&
        parsed.length === 3 &&
        parsed.every((v) => typeof v === 'number' && Number.isFinite(v)) &&
        parsed[0] >= 26 &&
        parsed[0] <= 40 &&
        parsed[1] >= 30 &&
        parsed[2] >= 10 &&
        parsed[2] <= 30 &&
        Math.abs(parsed.reduce((total, value) => total + value, 0) - 100) < 0.5
      )
    ) {
      return DEFAULT_EDITOR_LAYOUT
    }

    if (parsed[2] < MIN_PROPERTIES_LAYOUT_SIZE) {
      const increase = MIN_PROPERTIES_LAYOUT_SIZE - parsed[2]
      if (parsed[1] - increase >= 30) {
        return [parsed[0], parsed[1] - increase, MIN_PROPERTIES_LAYOUT_SIZE]
      }
    }

    return parsed
  } catch {
    return DEFAULT_EDITOR_LAYOUT
  }
}

export function saveEditorLayout(layout: number[]): void {
  if (!IS_BROWSER) return
  window.localStorage.setItem(EDITOR_LAYOUT_KEY, JSON.stringify(layout))
}
