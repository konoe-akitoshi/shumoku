export function mdTable(
  headers: readonly string[],
  rows: ReadonlyArray<readonly string[]>,
): string {
  const head = `| ${headers.map(escapeCell).join(' | ')} |`
  const rule = `| ${headers.map(() => '---').join(' | ')} |`
  const body = rows.map((row) => `| ${row.map(escapeCell).join(' | ')} |`)
  return [head, rule, ...body].join('\n')
}

export function joinBlocks(blocks: ReadonlyArray<string | undefined | false>): string {
  return blocks
    .filter((block): block is string => typeof block === 'string' && block.trim().length > 0)
    .join('\n\n')
}

export function joinText(parts: ReadonlyArray<string | undefined | false>): string {
  return parts
    .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function escapeCell(value: string): string {
  return value.replaceAll('|', '\\|').replace(/\s*\n\s*/g, ' ')
}
