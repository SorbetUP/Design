import { describe, expect, test } from 'bun:test'

import { calc } from '@open-pencil/core/tools'

describe('calc tool', () => {
  test('evaluates supported arithmetic and functions', () => {
    expect(calc.execute({} as never, { expr: '844 - 56 - 96 - 82' })).toEqual({
      expr: '844 - 56 - 96 - 82',
      result: 610
    })
    expect(calc.execute({} as never, { expr: 'floor(390 * 0.6)' })).toEqual({
      expr: 'floor(390 * 0.6)',
      result: 234
    })
    expect(calc.execute({} as never, { expr: '2 ** 3 ** 2' })).toEqual({
      expr: '2 ** 3 ** 2',
      result: 512
    })
  })

  test('rejects executable or unsupported expressions', () => {
    const result = calc.execute({} as never, { expr: 'constructor.constructor("return 1")()' })
    expect(result).toMatchObject({ expr: 'constructor.constructor("return 1")()' })
    expect((result as { error?: string }).error).toBeTruthy()
  })
})
