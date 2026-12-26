import type { EditorStore } from '@/app/editor/active-store'

import { loadWorkspaceSnapshot } from './storage'
import type { OnlookWorkspaceSnapshot } from './types'

function line(label: string, value: string): string {
  return `- ${label}: ${value}`
}

const MAX_WORKSPACE_CONTEXT_CHARS = 18_000
const MAX_PROJECT_PROMPT_CHARS = 4_000

function excerpt(value: string, limit: number): string {
  const normalized = value.trim()
  if (normalized.length <= limit) return normalized
  return `${normalized.slice(0, limit)}…`
}

function formatSnapshot(snapshot: OnlookWorkspaceSnapshot): string {
  const sections: string[] = []
  if (snapshot.projectPrompt.trim()) {
    sections.push(`Project brief:\n${excerpt(snapshot.projectPrompt, MAX_PROJECT_PROMPT_CHARS)}`)
  }

  if (snapshot.tokens.length > 0) {
    sections.push(
      `Design tokens:\n${snapshot.tokens
        .slice(0, 80)
        .map((token) => line(`${token.category}/${token.name}`, excerpt(token.value, 300)))
        .join('\n')}`
    )
  }

  const enabledPresets = snapshot.responsivePresets.filter((preset) => preset.enabled)
  if (enabledPresets.length > 0) {
    sections.push(
      `Responsive targets:\n${enabledPresets
        .map((preset) => line(preset.name, `${preset.width}×${preset.height}`))
        .join('\n')}`
    )
  }

  if (snapshot.references.length > 0) {
    sections.push(
      `Reference library (use these before inventing new patterns):\n${snapshot.references
        .slice(0, 40)
        .map((reference) => {
          const location = reference.url ?? reference.path ?? 'local reference'
          // Detailed text is added only for an explicit `$Reference` citation
          // in the chat. Keeping the persistent context to metadata avoids
          // paying for every reference on every request.
          const available = reference.content ? ' · content available via $ citation' : ''
          return line(`${reference.kind}/${reference.name}`, `${location}${available}`)
        })
        .join('\n')}`
    )
  }

  const activeTheme = snapshot.themes.find((theme) => theme.id === snapshot.activeThemeId)
  if (activeTheme) {
    sections.push(
      `Active brand theme (${activeTheme.name}):\n${line('Description', excerpt(activeTheme.description, 500))}\n${line('AI directive', excerpt(activeTheme.guidance, 2_000))}\n${
        activeTheme.tokens.length
          ? `Tokens:\n${activeTheme.tokens
              .slice(0, 32)
              .map((token) => line(`${token.category}/${token.name}`, excerpt(token.value, 200)))
              .join('\n')}`
          : 'Tokens: none'
      }\n${
        activeTheme.referenceIds.length
          ? `Theme references: ${activeTheme.referenceIds
              .slice(0, 24)
              .map((id) => snapshot.references.find((reference) => reference.id === id)?.name ?? id)
              .join(', ')}`
          : 'Theme references: none'
      }`
    )
  }

  return sections.join('\n\n')
}

export function buildWorkspaceAgentContext(store: EditorStore): string {
  // Keep this key aligned with useOnlookWorkspace so the panel and agent read
  // the same project settings, including untitled browser documents.
  const snapshot = loadWorkspaceSnapshot(store.state.documentName || 'default')
  const components = [...store.graph.nodes.values()]
    .filter((node) => node.type === 'COMPONENT' || node.type === 'COMPONENT_SET')
    .map((node) => node.name)
    .filter((name): name is string => !!name.trim())

  const sections = [formatSnapshot(snapshot)]
  if (components.length > 0) {
    sections.push(
      `Existing reusable components in this document:\n${components
        .slice(0, 100)
        .map((name) => `- ${name}`)
        .join('\n')}`
    )
  }

  const rawContent = sections.filter(Boolean).join('\n\n')
  const content = excerpt(rawContent, MAX_WORKSPACE_CONTEXT_CHARS)
  if (!content) return ''

  return `\n\n## Project workspace context\nUse this context as persistent project guidance. Respect it when creating or editing designs. Prefer existing references and reusable components when they fit; do not duplicate a component without a reason.\n\n${content}`
}
