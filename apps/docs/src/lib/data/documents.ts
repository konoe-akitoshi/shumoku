import { Result } from '@praha/byethrow'
import { ErrorFactory } from '@praha/error-factory'
import { pipe } from '@shumoku/utils'

/** A Markdown document the site cannot publish. `source` is the file, or where it is declared. */
export class DocumentError extends ErrorFactory({
  name: 'DocumentError',
  message: ({ source, details }) => `${source}: ${details}`,
  fields: ErrorFactory.fields<{ source: string; details: string }>(),
}) {}

/**
 * Splits the frontmatter of a Markdown document from its body. It takes `key: value` lines, where
 * `true` and `false` become booleans, and a `key:` followed by indented `- item` lines.
 */
export function parseFrontmatter(
  contents: string,
  file: string,
): Result.Result<{ metadata: Record<string, unknown>; body: string }, DocumentError> {
  const [, frontmatter, body] = contents.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/) ?? []
  if (frontmatter === undefined || body === undefined) {
    return Result.fail(
      new DocumentError({ source: file, details: 'must start with YAML frontmatter' }),
    )
  }

  return pipe(
    Result.sequence(frontmatter.split(/\n(?!\s+-\s)/), (field) => {
      const [, key, value, items] =
        field.match(/^([A-Za-z][A-Za-z0-9]*):[^\S\n]*(.*)((?:\n\s+-\s+.+)*)$/) ?? []
      if (!key || value === undefined || (value && items)) {
        return Result.fail(
          new DocumentError({ source: file, details: `unsupported frontmatter: ${field}` }),
        )
      }

      return Result.succeed([key, value ? scalar(value) : listItems(items ?? '')] as const)
    }),
    Result.map((entries) => ({ metadata: Object.fromEntries(entries), body })),
  )
}

function scalar(value: string): string | boolean {
  if (value === 'true') return true
  if (value === 'false') return false

  return value
}

function listItems(lines: string): string[] {
  return [...lines.matchAll(/^\s+-\s+(.+)$/gm)].flatMap(([, item]) => item ?? [])
}
