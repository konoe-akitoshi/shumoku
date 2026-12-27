import { type distill, type Out, type Type, type } from 'arktype'
import type { SchemaIssue, SchemaResult } from 'valof'

function formatIssue(issue: SchemaIssue): string {
  const path = issue.path
    ?.map((segment) => (typeof segment === 'object' && segment !== null ? segment.key : segment))
    .map(String)
    .join('.')

  return path ? `${issue.message} at ${path}` : issue.message
}

function formatIssues(issues: Iterable<SchemaIssue>): string {
  return Array.from(issues, formatIssue).join('\n')
}

/** Unwraps a `valof` `schema()` result, throwing an error with every issue and its path. */
export function unwrap<T>(result: SchemaResult<T>): T {
  if (result.issues) throw new Error(formatIssues(result.issues))

  return result.value
}

/**
 * Parses `value` with an ArkType schema, or throws an error with every issue and its path.
 * `context` is what the stack trace cannot tell, such as the file `value` came from.
 */
export function parse<T>(schema: Type<T>, value: unknown, context?: string): distill.Out<T> {
  const result = schema(value)
  if (!(result instanceof type.errors)) return result as distill.Out<T>

  const summary = formatIssues(result)
  throw new Error(context ? `${context}: ${summary}` : summary, { cause: result })
}

/** An object field that may be omitted or `undefined`, normalized to `undefined`. */
export function optionalField<T>(
  field: Type<T>,
): readonly [
  Type<(In: distill.In<T> | undefined) => Out<distill.Out<T> | undefined>>,
  '=',
  () => undefined,
] {
  return (field.or('undefined') as Type<unknown>).default(() => undefined) as unknown as readonly [
    Type<(In: distill.In<T> | undefined) => Out<distill.Out<T> | undefined>>,
    '=',
    () => undefined,
  ]
}

/**
 * Nests a `Val` inside an ArkType schema: validates with `inner`, then seals with `companion.seal`.
 * Accepts both raw data (via `fromRaw`) and already-sealed values (via `seal`).
 */
export function valSchema<T, V>(
  inner: Type<T>,
  companion: { readonly seal: (value: distill.Out<T>) => V },
): Type<(In: distill.In<T>) => Out<V>> {
  return (inner as Type<unknown>).pipe((value) => companion.seal(value as distill.Out<T>)) as Type<
    (In: distill.In<T>) => Out<V>
  >
}
