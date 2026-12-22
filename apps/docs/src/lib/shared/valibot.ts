import { pipe } from '@shumoku/utils'
import * as v from 'valibot'

/** What a seal takes: a nested Val, or the plain data it seals. */
type DeepReadonly<T> = T extends string | number | boolean
  ? T
  : T extends object
    ? // oxlint-disable-next-line valof/no-data-type-outside-valof -- derived from a schema, which defines the data
      { readonly [K in keyof T]: DeepReadonly<T[K]> }
    : T

export function optionalField<const T extends v.GenericSchema>(schema: T) {
  return v.optional(schema, () => undefined)
}

/**
 * Parses `value`, or throws an error whose cause is valibot's. `context` is what the stack trace
 * cannot tell, such as the file `value` came from.
 */
export function parse<T>(schema: v.GenericSchema<unknown, T>, value: unknown, context?: string): T {
  const result = v.safeParse(schema, value)
  if (result.success) return result.output

  const summary = v.summarize(result.issues)
  throw new Error(context ? `${context}: ${summary}` : summary, {
    cause: new v.ValiError(result.issues),
  })
}

/** The schema of a Val: runs its `seal` and reports the seal's issues at their own paths. */
export function schemaFrom<TInput, TVal>(seal: (value: TInput) => TVal) {
  return v.pipe(
    v.custom<TInput>(() => true),
    v.rawTransform<TInput, TVal>(({ dataset, addIssue, NEVER }) => {
      try {
        return seal(dataset.value)
      } catch (error) {
        if (!(error instanceof Error && v.isValiError(error.cause))) throw error

        for (const { message, input, expected, received, path } of error.cause.issues) {
          addIssue({ message, input, expected: expected ?? undefined, received, path })
        }

        return NEVER
      }
    }),
  )
}

/**
 * The seal of a Val that `schema` alone validates: `.implSeal(sealWith<User>()(UserSchema))`. The
 * two calls let `TVal` be written while the schema's types are inferred.
 */
export function sealWith<TVal>() {
  return <TInput, TOutput>(schema: v.GenericSchema<TInput, TOutput>) =>
    (value: DeepReadonly<TInput>, seal: (value: TOutput) => TVal): TVal =>
      pipe(parse(schema, value), seal)
}
