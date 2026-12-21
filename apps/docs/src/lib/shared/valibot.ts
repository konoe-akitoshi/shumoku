import { Result } from '@praha/byethrow'
import { ErrorFactory } from '@praha/error-factory'
import * as v from 'valibot'

export class SchemaParseError extends ErrorFactory({
  name: 'SchemaParseError',
  message: ({ context, details }) => `${context}: ${details}`,
  fields: ErrorFactory.fields<{ context: string; details: string }>(),
}) {}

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
    return Result.fail(new SchemaParseError({ context, details: v.summarize(result.issues) }))
  }

  return Result.succeed(result.output)
}
