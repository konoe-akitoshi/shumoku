// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only
// For commercial licensing, contact: contact@shumoku.dev

import { describe, expect, it } from 'vitest'
import { createRequestCache } from './request-cache.js'

/** A load whose answer the test releases, counting how often it was asked. */
function deferredLoad<T>() {
  const state = { calls: 0, release: (_: T) => {}, fail: (_: Error) => {} }
  const load = () => {
    state.calls += 1
    return new Promise<T>((resolve, reject) => {
      state.release = resolve
      state.fail = reject
    })
  }
  return { state, load }
}

describe('createRequestCache', () => {
  it('shares the request in flight among calls', async () => {
    const cache = createRequestCache<string>(1000)
    const { state, load } = deferredLoad<string>()
    const first = cache.get(load)
    const second = cache.get(load)
    state.release('v')
    expect(await first).toBe('v')
    expect(await second).toBe('v')
    expect(state.calls).toBe(1)
  })

  it('keeps a success until the time to live passes', async () => {
    const clock = { t: 0 }
    const cache = createRequestCache<number>(1000, () => clock.t)
    const counter = { calls: 0 }
    const load = async () => ++counter.calls
    expect(await cache.get(load)).toBe(1)
    clock.t = 999
    expect(await cache.get(load)).toBe(1)
    clock.t = 2000
    expect(await cache.get(load)).toBe(2)
  })

  it('does not keep a failure', async () => {
    const cache = createRequestCache<string>(1000)
    const { state, load } = deferredLoad<string>()
    const failed = cache.get(load)
    state.fail(new Error('down'))
    await expect(failed).rejects.toThrow('down')
    const retried = cache.get(load)
    state.release('v')
    expect(await retried).toBe('v')
    expect(state.calls).toBe(2)
  })

  it('does not keep a request that outlives clear()', async () => {
    const cache = createRequestCache<string>(1000)
    const stale = deferredLoad<string>()
    const old = cache.get(stale.load)
    cache.clear()
    const fresh = deferredLoad<string>()
    const current = cache.get(fresh.load)
    stale.state.release('old')
    expect(await old).toBe('old')
    fresh.state.release('new')
    expect(await current).toBe('new')
    expect(await cache.get(fresh.load)).toBe('new')
    expect(fresh.state.calls).toBe(1)
  })

  it('turns a load that throws into a rejection', async () => {
    const cache = createRequestCache<string>(1000)
    await expect(
      cache.get(() => {
        throw new Error('sync')
      }),
    ).rejects.toThrow('sync')
  })
})
