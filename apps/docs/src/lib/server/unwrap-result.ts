import { Result } from '@praha/byethrow'

/** Unwraps a Result at SvelteKit or script boundaries, throwing the typed domain error on failure. */
export function unwrapResult<T>(result: Result.Result<T, unknown>): T {
  if (Result.isFailure(result)) throw result.error

  return result.value
}
