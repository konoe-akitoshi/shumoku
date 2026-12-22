import type { Result } from '@praha/byethrow'
import { parseWithContext, type SchemaParseError, schemaFrom } from './valibot'

/** Seals unchecked test data with `seal`, reporting failures under `context`. */
export function fromRaw<TInput, TVal>(
  seal: (value: TInput) => Result.Result<TVal, SchemaParseError>,
  value: unknown,
  context: string,
): Result.Result<TVal, SchemaParseError> {
  return parseWithContext(schemaFrom(seal), value, context)
}
