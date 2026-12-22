import type { Result } from '@praha/byethrow'
import { parse, type SchemaParseError, schemaFrom } from './valibot'

/** Seals unchecked test data with `seal`. */
export function fromRaw<TInput, TVal>(
  seal: (value: TInput) => Result.Result<TVal, SchemaParseError>,
  value: unknown,
): Result.Result<TVal, SchemaParseError> {
  return parse(schemaFrom(seal), value)
}
