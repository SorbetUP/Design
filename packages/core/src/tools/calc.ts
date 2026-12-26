import * as v from 'valibot'

import { defineTool } from './schema'

type ArithmeticFunction = (...args: number[]) => number

const FUNCTIONS: Record<string, ArithmeticFunction> = {
  abs: Math.abs,
  ceil: Math.ceil,
  floor: Math.floor,
  max: Math.max,
  min: Math.min,
  round: Math.round,
  sqrt: Math.sqrt,
  pow: Math.pow
}

function evaluateArithmeticExpression(source: string): number {
  let index = 0

  const skipWhitespace = (): void => {
    while (/\s/.test(source[index] ?? '')) index += 1
  }

  const consume = (token: string): boolean => {
    skipWhitespace()
    if (!source.startsWith(token, index)) return false
    index += token.length
    return true
  }

  const consumeSingle = (token: string): boolean => {
    skipWhitespace()
    if (token === '*' && source.startsWith('**', index)) return false
    return consume(token)
  }

  const expect = (token: string): void => {
    if (!consume(token)) throw new Error(`Expected "${token}" at position ${index}.`)
  }

  const parseAddSub = (): number => {
    let value = parseMulDiv()
    let keepParsing = true
    while (keepParsing) {
      if (consume('+')) value += parseMulDiv()
      else if (consume('-')) value -= parseMulDiv()
      else keepParsing = false
    }
    return value
  }

  const parseMulDiv = (): number => {
    let value = parseUnary()
    let keepParsing = true
    while (keepParsing) {
      if (consumeSingle('*')) value *= parseUnary()
      else if (consume('/')) value /= parseUnary()
      else if (consume('%')) value %= parseUnary()
      else keepParsing = false
    }
    return value
  }

  const parsePower = (): number => {
    const value = parsePrimary()
    if (!consume('**')) return value
    return value ** parseUnary()
  }

  const parseUnary = (): number => {
    if (consume('+')) return parseUnary()
    if (consume('-')) return -parseUnary()
    return parsePower()
  }

  const parsePrimary = (): number => {
    skipWhitespace()
    if (consume('(')) {
      const value = parseAddSub()
      expect(')')
      return value
    }

    const numberMatch = source.slice(index).match(/^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/)
    if (numberMatch) {
      index += numberMatch[0].length
      return Number(numberMatch[0])
    }

    const nameMatch = source.slice(index).match(/^[A-Za-z_][A-Za-z0-9_]*/)
    if (!nameMatch) throw new Error(`Unexpected token at position ${index}.`)
    const name = nameMatch[0]
    index += name.length
    if (!Object.hasOwn(FUNCTIONS, name)) throw new Error(`Unknown function "${name}".`)
    const fn = FUNCTIONS[name]
    expect('(')
    const args: number[] = []
    if (!consume(')')) {
      do args.push(parseAddSub())
      while (consume(','))
      expect(')')
    }
    if (
      (name === 'abs' ||
        name === 'ceil' ||
        name === 'floor' ||
        name === 'round' ||
        name === 'sqrt') &&
      args.length !== 1
    ) {
      throw new Error(`${name} expects one argument.`)
    }
    if (
      (name === 'pow' && args.length !== 2) ||
      ((name === 'min' || name === 'max') && args.length === 0)
    ) {
      throw new Error(`${name} received an invalid number of arguments.`)
    }
    return fn(...args)
  }

  const result = parseAddSub()
  skipWhitespace()
  if (index !== source.length) throw new Error(`Unexpected token at position ${index}.`)
  if (!Number.isFinite(result)) throw new Error(`Produced ${String(result)}`)
  return result
}

function evalExpr(
  expr: string
): { expr: string; result: number } | { expr: string; error: string } {
  try {
    return { expr, result: evaluateArithmeticExpression(expr) }
  } catch (e) {
    return { expr, error: e instanceof Error ? e.message : String(e) }
  }
}

export const calc = defineTool({
  name: 'calc',
  description:
    'Arithmetic calculator. ALWAYS use instead of mental math. ' +
    'Pass one expression or a JSON array of expressions — all evaluated in one call. ' +
    'Supports: + - * / % ** ( ) min max floor ceil round abs sqrt pow. ' +
    'Examples: "844 - 56 - 96 - 82", \'["1440 * 8 / 12", "(952 - 16) / 2", "floor(390 * 0.6)"]\'',
  execution: { kind: 'sync', mutation: 'none' },
  exposure: { webmcp: false },
  input: v.object({
    expr: v.pipe(v.string(), v.description('Single expression or JSON array of expressions'))
  }),
  execute: (_figma, { expr }) => {
    let exprs: string[]
    try {
      const parsed = JSON.parse(expr)
      exprs = Array.isArray(parsed) ? parsed : [expr]
    } catch {
      exprs = [expr]
    }

    if (exprs.length === 1) {
      return evalExpr(exprs[0])
    }

    return { results: exprs.map(evalExpr) }
  }
})
