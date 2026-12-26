import { IS_BROWSER } from '@/constants'

export function loadBranchState<T>(key: string, fallback: T): T {
  if (!IS_BROWSER) return fallback
  try {
    // This module is the dedicated persistence boundary for editor branches.
    // oxlint-disable-next-line open-pencil/no-direct-storage-access
    const raw = window.localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch (error) {
    console.warn('[Branches] Could not restore branch snapshots.', error)
    return fallback
  }
}

export function saveBranchState(key: string, value: unknown): void {
  if (!IS_BROWSER) return
  try {
    // This module is the dedicated persistence boundary for editor branches.
    // oxlint-disable-next-line open-pencil/no-direct-storage-access
    window.localStorage.setItem(key, JSON.stringify(value))
  } catch (error) {
    console.warn('[Branches] Could not persist branch snapshots.', error)
  }
}
