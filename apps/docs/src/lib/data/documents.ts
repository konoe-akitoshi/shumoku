/**
 * Splits the frontmatter of a Markdown document from its body. It takes `key: value` lines, where
 * `true` and `false` become booleans, and a `key:` followed by indented `- item` lines.
 */
export function parseFrontmatter(
  contents: string,
  file: string,
): { metadata: Record<string, unknown>; body: string } {
  const [, frontmatter, body] = contents.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/) ?? []
  if (frontmatter === undefined || body === undefined) {
    throw new Error(`${file}: must start with YAML frontmatter`)
  }

  const entries = frontmatter.split(/\n(?![ \t]+-[ \t])/).map((field) => {
    const [line = '', ...rest] = field.split('\n')
    const [, key, value] = line.match(/^([A-Za-z][A-Za-z0-9]*):[ \t]*(\S.*)?$/) ?? []
    const items = rest.flatMap((item) => item.match(/^[ \t]+-[ \t]+(\S.*)$/)?.[1] ?? [])
    if (!key || items.length < rest.length || (value && items.length > 0)) {
      throw new Error(`${file}: unsupported frontmatter: ${field}`)
    }

    return [key, value ? scalar(value) : items] as const
  })

  return { metadata: Object.fromEntries(entries), body }
}

function scalar(value: string): string | boolean {
  if (value === 'true') return true
  if (value === 'false') return false

  return value
}
