import { parse, schemaFrom } from './valibot'

/** Seals unchecked test data with `seal`. */
export function fromRaw<TInput, TVal>(seal: (value: TInput) => TVal, value: unknown): TVal {
  return parse(schemaFrom(seal), value)
}
