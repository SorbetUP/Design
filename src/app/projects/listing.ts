import type { Project } from './types'

export type ProjectSort = 'recent' | 'name'

export function listProjects(
  projects: readonly Project[],
  query: string,
  sort: ProjectSort
): Project[] {
  const needle = query.trim().toLocaleLowerCase()
  return projects
    .filter((project) => project.name.toLocaleLowerCase().includes(needle))
    .sort((a, b) => (sort === 'name' ? a.name.localeCompare(b.name) : b.updatedAt - a.updatedAt))
}

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

interface EditedMessages {
  editedNow: string
  edited(values: { time: string }): string
}

export function editedLabel(
  updatedAt: number,
  locale: string,
  messages: EditedMessages,
  now = Date.now()
): string {
  const elapsed = Math.max(0, now - updatedAt)
  if (elapsed < MINUTE) return messages.editedNow
  const format = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
  let time: string
  if (elapsed < HOUR) time = format.format(-Math.floor(elapsed / MINUTE), 'minute')
  else if (elapsed < DAY) time = format.format(-Math.floor(elapsed / HOUR), 'hour')
  else time = format.format(-Math.floor(elapsed / DAY), 'day')
  return messages.edited({ time })
}
