// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only
// For commercial licensing, contact: contact@shumoku.dev

/** One upstream listing shared by the calls of a burst. See `createRequestCache`. */
export interface RequestCache<T> {
  /** The cached value while fresh, else the request in flight, else a new `load()`. */
  get(load: () => Promise<T>): Promise<T>
  /** Forget the value and the request in flight; a request finishing later is not cached. */
  clear(): void
}

/**
 * Share one upstream request among the calls of a burst. Auto-mapping asks once per mapped
 * host, so a plugin that lists a whole inventory per call would list it once per host.
 * Calls made while a request is in flight share it, and a success is kept for `ttlMs`.
 * A failure is not kept: the next call asks again.
 */
export function createRequestCache<T>(
  ttlMs: number,
  now: () => number = Date.now,
): RequestCache<T> {
  let cached: { value: T; expiresAt: number } | null = null
  // A fresh object per request, so a request outlived by `clear()` can tell it is stale.
  let pending: { promise: Promise<T> } | null = null

  return {
    get(load) {
      if (cached && cached.expiresAt > now()) return Promise.resolve(cached.value)
      if (pending) return pending.promise
      const entry: { promise: Promise<T> } = {
        promise: new Promise<T>((resolve) => resolve(load()))
          .then((value) => {
            if (pending === entry) cached = { value, expiresAt: now() + ttlMs }
            return value
          })
          .finally(() => {
            if (pending === entry) pending = null
          }),
      }
      pending = entry
      return entry.promise
    },
    clear() {
      cached = null
      pending = null
    },
  }
}
