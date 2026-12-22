import { Result } from '@praha/byethrow'
import { ErrorFactory } from '@praha/error-factory'
import { pipe } from '@shumoku/utils'
import * as v from 'valibot'

export class SchemaParseError extends ErrorFactory({
  name: 'SchemaParseError',
  message: ({ context, issues }) =>
    context ? `${context}: ${v.summarize(issues)}` : v.summarize(issues),
  fields: ErrorFactory.fields<{
    context: string | undefined
    issues: [v.BaseIssue<unknown>, ...v.BaseIssue<unknown>[]]
  }>(),
}) {}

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

/** Parses `value`. `context` is what the stack trace cannot tell, such as the file it came from. */
export function parse<T>(
  schema: v.GenericSchema<unknown, T>,
  value: unknown,
  context?: string,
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

/**
 * The seal of a Val that `schema` alone validates: `.implSeal(sealWith<User>()(UserSchema))`. The
 * two calls let `TVal` be written while the schema's types are inferred.
 */
export function sealWith<TVal>() {
  return <TInput, TOutput>(schema: v.GenericSchema<TInput, TOutput>) =>
    (
      value: DeepReadonly<TInput>,
      seal: (value: TOutput) => TVal,
    ): Result.Result<TVal, SchemaParseError> =>
      pipe(parse(schema, value), Result.map(seal))
}
