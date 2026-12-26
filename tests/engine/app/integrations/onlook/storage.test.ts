import { describe, expect, test } from 'bun:test'

import {
  fromWorkspaceManifest,
  normalizeWorkspaceSnapshot,
  toWorkspaceManifest
} from '@/app/integrations/onlook/storage'

describe('Onlook workspace manifest', () => {
  test('normalizes untrusted workspace data', () => {
    const snapshot = normalizeWorkspaceSnapshot({
      connectionMode: 'server',
      serverUrl: 'http://127.0.0.1:8787',
      reflection: 'medium',
      tokens: [{ name: 'brand', value: '#0aa' }, { name: '' }],
      references: [{ name: 'Sidebar', kind: 'interface' }, { name: '' }]
    })

    expect(snapshot.connectionMode).toBe('server')
    expect(snapshot.serverUrl).toBe('http://127.0.0.1:8787')
    expect(snapshot.reflection).toBe('medium')
    expect(snapshot.tokens).toHaveLength(1)
    expect(snapshot.references).toHaveLength(1)
    expect(snapshot.responsivePresets).toHaveLength(3)
  })

  test('round-trips the portable manifest envelope', () => {
    const source = normalizeWorkspaceSnapshot({
      projectPrompt: 'Use the shared sidebar',
      model: 'codex/gpt-5',
      references: [{ id: 'ref-1', name: 'sidebar.fig', kind: 'interface', addedAt: 'today' }]
    })

    expect(fromWorkspaceManifest(toWorkspaceManifest(source))).toEqual(source)
  })

  test('keeps comments', () => {
    const snapshot = normalizeWorkspaceSnapshot({
      comments: [
        { id: 'comment-1', author: 'alice', text: 'Use the shared component', resolved: false }
      ]
    })

    expect(snapshot.comments[0]?.text).toBe('Use the shared component')
  })

  test('imports the legacy Onlook token object format', () => {
    const snapshot = normalizeWorkspaceSnapshot({
      tokens: { 'color.primary': '#00a98f', 'space.md': '16px' },
      responsivePresets: [],
      comments: [{ id: 'c1', author: 'alice', text: 'Keep this', createdAt: 'today' }]
    })

    expect(snapshot.tokens.map((token) => token.name)).toEqual(['color.primary', 'space.md'])
    expect(snapshot.tokens[1]?.value).toBe('16px')
    expect(snapshot.comments[0]?.resolved).toBe(false)
  })

  test('removes theme references that are not in the library', () => {
    const snapshot = normalizeWorkspaceSnapshot({
      references: [{ id: 'kept', name: 'Keep me', kind: 'file' }],
      themes: [
        {
          id: 'theme-1',
          name: 'Editorial',
          referenceIds: ['kept', 'missing'],
          tokens: []
        }
      ],
      activeThemeId: 'theme-1'
    })

    expect(snapshot.themes[0]?.referenceIds).toEqual(['kept'])
    expect(snapshot.activeThemeId).toBe('theme-1')
  })
})
