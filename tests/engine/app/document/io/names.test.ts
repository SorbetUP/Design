import { describe, expect, test } from 'bun:test'

import { documentNameFromFigPath, downloadNameFromPath } from '@/app/document/io/names'

describe('document file names', () => {
  test('falls back safely when a save path is missing', () => {
    expect(documentNameFromFigPath(undefined)).toBe('Untitled')
    expect(documentNameFromFigPath(null)).toBe('Untitled')
    expect(downloadNameFromPath(undefined)).toBe('Untitled.fig')
  })

  test('normalizes platform-specific FIG paths', () => {
    expect(documentNameFromFigPath('/tmp/design.fig')).toBe('design')
    expect(documentNameFromFigPath('C:\\design.fig')).toBe('design')
  })
})
