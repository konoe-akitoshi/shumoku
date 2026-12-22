/** The frontmatter lines of a Markdown document and its body, or `undefined` without frontmatter. */
export function splitFrontmatter(contents: string): { lines: string[]; body: string } | undefined {
  const [, frontmatter, body] = contents.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/) ?? []
  if (frontmatter === undefined || body === undefined) return undefined

  return { lines: frontmatter.split('\n'), body }
}
