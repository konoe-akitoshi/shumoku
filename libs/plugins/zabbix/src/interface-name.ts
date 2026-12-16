/**
 * Reading an interface name out of a Zabbix item's key and name. Written with index
 * searches, not backtracking regular expressions, so a long key or name costs linear time.
 * Each function gives what the regular expression it replaced gave, line breaks included.
 */

/** What a regular expression's `.` does not match. */
const LINE_BREAK = /[\n\r\u2028\u2029]/

/**
 * What a key's brackets hold, from the first `[` to the last `]` on its line:
 * `net.if.in[eth0]` → `eth0`. Was `/\[(.+)\]/`.
 */
export function keyBracket(key: string): string | undefined {
  // A later `[` on the same line only narrows the brackets, so the first one on each line decides.
  for (const line of key.split(LINE_BREAK)) {
    const open = line.indexOf('[')
    const close = line.lastIndexOf(']')
    if (open >= 0 && close > open + 1) return line.slice(open + 1, close).trim()
  }
  return undefined
}

/**
 * A name without one trailing parenthesised alias: `eth0 (uplink)` → `eth0`.
 * Was `.replace(/\s*\([^)]*\)\s*$/, '').trim()`.
 */
export function withoutAlias(name: string): string {
  const end = name.trimEnd()
  if (!end.endsWith(')')) return name.trim()
  // The alias opens at the first `(` after the `)` before the last one.
  const open = end.indexOf('(', end.lastIndexOf(')', end.length - 2) + 1)
  return (open < 0 ? end : end.slice(0, open)).trim()
}

/**
 * The interface an item name is about:
 *   "Interface GigabitEthernet0/0(Uplink): Bits received" → "GigabitEthernet0/0"
 *   "Interface eth0: Incoming network traffic" → "eth0"
 * A name of another shape is returned whole. Was `/^Interface\s+(.+?)(?:\(.*?\))?:\s/`.
 */
export function interfaceOfItemName(itemName: string): string {
  const head = /^Interface\s+/.exec(itemName)?.[0]
  if (!head) return itemName
  const start = head.length
  const lineEnd = lineEndFrom(itemName, start)
  const end = nameEnd(itemName, start + 1, lineEnd)
  if (end >= 0) return itemName.slice(start, end).trim()
  // The regular expression then gave the name the last character of the spacing before it, so
  // a name of that one space could end where the spacing does. Trimmed, it is empty.
  const lastSpace = itemName.charAt(start - 1)
  const spacingLeft = head.length > 'Interface '.length && !LINE_BREAK.test(lastSpace)
  return spacingLeft && nameEnd(itemName, start, lineEnd) === start ? '' : itemName
}

/**
 * Where a name ends, at or after `from` and before `lineEnd`: at the first `: `, or earlier at
 * a `(` whose alias is closed by a `): ` on the same line.
 */
function nameEnd(text: string, from: number, lineEnd: number): number {
  const colon = indexOfPattern(text, /:\s/, from)
  const colonEnd = colon >= 0 && colon < lineEnd ? colon : -1
  const paren = text.indexOf('(', from)
  const close = paren >= 0 && paren < lineEnd ? indexOfPattern(text, /\):\s/, paren + 1) : -1
  const parenEnd = close >= 0 && close < lineEnd ? paren : -1
  if (parenEnd < 0) return colonEnd
  return colonEnd < 0 ? parenEnd : Math.min(colonEnd, parenEnd)
}

/** The index of the first line break at or after `from`, or the text's length. */
function lineEndFrom(text: string, from: number): number {
  const at = indexOfPattern(text, LINE_BREAK, from)
  return at < 0 ? text.length : at
}

function indexOfPattern(text: string, pattern: RegExp, from: number): number {
  const at = text.slice(from).search(pattern)
  return at < 0 ? -1 : from + at
}
