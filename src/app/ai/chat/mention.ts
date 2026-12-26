export function singleLine(value: string): string {
  return value
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** Match `<sigil><name>` as a whole word, tolerating any whitespace inside the name. */
export function mentionPattern(sigil: '@' | '$', name: string): RegExp {
  const words = singleLine(name).split(' ').filter(Boolean).map(escapeRegExp).join('\\s+')
  return new RegExp(`(^|\\s)\\${sigil}${words}(?=$|[\\s.,!?;:)}\\]])`, 'gi')
}
