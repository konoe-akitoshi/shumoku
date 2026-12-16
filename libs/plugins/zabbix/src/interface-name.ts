/**
 * Reading an interface name out of a Zabbix item's key and name. Written with index
 * searches, not backtracking regular expressions, so a long key or name costs linear time.
 */

/** What a key's brackets hold, from the first `[` to the last `]`: `net.if.in[eth0]` → `eth0`. */
export function keyBracket(key: string): string | undefined {
  const open = key.indexOf('[')
  const close = key.lastIndexOf(']')
  return open >= 0 && close > open + 1 ? key.slice(open + 1, close).trim() : undefined
}

/** A name without one trailing parenthesised alias: `eth0 (uplink)` → `eth0`. */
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
 * A name of another shape is returned whole.
 */
export function interfaceOfItemName(itemName: string): string {
  const head = /^Interface\s+/.exec(itemName)?.[0]
  if (!head) return itemName
  const start = head.length
  // The name is at least one character and ends at the first `: `, or earlier at a `(`
  // whose alias is closed by a `): ` further on.
  const colon = indexOfPattern(itemName, /:\s/, start + 1)
  const paren = itemName.indexOf('(', start + 1)
  const aliasCloses = paren >= 0 && indexOfPattern(itemName, /\):\s/, paren + 1) >= 0
  const end = aliasCloses && (colon < 0 || paren < colon) ? paren : colon
  return end < 0 ? itemName : itemName.slice(start, end).trim()
}

function indexOfPattern(text: string, pattern: RegExp, from: number): number {
  const at = text.slice(from).search(pattern)
  return at < 0 ? -1 : from + at
}
