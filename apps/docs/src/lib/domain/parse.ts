// The browser loads the modules in `domain/` too, so none of them imports `node:*`.
import { Result } from '@praha/byethrow'
import { ErrorFactory } from '@praha/error-factory'
import * as v from 'valibot'

export const LocaleSchema = v.picklist(['en', 'ja'])

export class ModelParseError extends ErrorFactory({
  name: 'ModelParseError',
  message: ({ context, details }) => `${context}: ${details}`,
  fields: ErrorFactory.fields<{ context: string; details: string }>(),
}) {}

export function optionalField<const T extends v.GenericSchema>(schema: T) {
  return v.optional(schema, () => undefined)
}

export function parseModel<T>(
  schema: v.GenericSchema<unknown, T>,
  value: unknown,
  context: string,
): Result.Result<T, ModelParseError> {
  const result = v.safeParse(schema, value)
  if (!result.success) {
    return Result.fail(new ModelParseError({ context, details: v.summarize(result.issues) }))
  }

  return Result.succeed(result.output)
}
