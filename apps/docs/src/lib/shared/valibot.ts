import { Result } from '@praha/byethrow'
import { ErrorFactory } from '@praha/error-factory'
import * as v from 'valibot'

export class SchemaParseError extends ErrorFactory({
  name: 'SchemaParseError',
  message: ({ context, issues }) => `${context}: ${v.summarize(issues)}`,
  fields: ErrorFactory.fields<{
    context: string
    issues: [v.BaseIssue<unknown>, ...v.BaseIssue<unknown>[]]
  }>(),
}) {}

/** What a seal that parses with `TSchema` takes: a nested Val, or the plain data it seals. */
export type SealInput<TSchema extends v.GenericSchema> = DeepReadonly<v.InferInput<TSchema>>

type DeepReadonly<T> = T extends string | number | boolean
  ? T
  : T extends object
    ? // oxlint-disable-next-line valof/no-data-type-outside-valof -- derived from a schema, which defines the data
      { readonly [K in keyof T]: DeepReadonly<T[K]> }
    : T

export function optionalField<const T extends v.GenericSchema>(schema: T) {
  return v.optional(schema, () => undefined)
}

export function parseWithContext<T>(
  schema: v.GenericSchema<unknown, T>,
  value: unknown,
  context: string,
): Result.Result<T, SchemaParseError> {
  const result = v.safeParse(schema, value)
  if (!result.success) {
    return Result.fail(new SchemaParseError({ context, issues: result.issues }))
  }

  return Result.succeed(result.output)
}

/** The schema of a Val: runs its `seal` and reports the seal's issues at their own paths. */
export function schemaFrom<TInput, TVal>(
  seal: (value: TInput) => Result.Result<TVal, SchemaParseError>,
) {
  return v.pipe(
    v.custom<TInput>(() => true),
    v.rawTransform<TInput, TVal>(({ dataset, addIssue, NEVER }) => {
      const sealed = seal(dataset.value)
      if (Result.isSuccess(sealed)) return sealed.value

      for (const { message, input, expected, received, path } of sealed.error.issues) {
        addIssue({ message, input, expected: expected ?? undefined, received, path })
      }

      return NEVER
    }),
  )
}
