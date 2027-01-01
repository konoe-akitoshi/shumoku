// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only
// For commercial licensing, contact: contact@shumoku.dev

import { describe, expect, expectTypeOf, test, vi } from 'vitest'
import { flow, pipe, tap } from './index.js'

describe('pipe', () => {
  test('passes a value through sync steps from left to right', () => {
    const result = pipe(
      '  hello  ',
      (text) => text.trim(),
      (text) => text.length,
      (length) => ({ length, ok: length > 0 }),
    )

    expectTypeOf(result).toEqualTypeOf<{ length: number; ok: boolean }>()
    expect(result).toEqual({ length: 5, ok: true })
  })

  test('supports a single step', () => {
    const result = pipe(21, (value) => value * 2)

    expectTypeOf(result).toEqualTypeOf<number>()
    expect(result).toBe(42)
  })
})

describe('flow', () => {
  test('awaits the initial value and mixes sync and async steps', async () => {
    const result = flow(
      Promise.resolve('abc'),
      (text) => text.length,
      async (length) => length * 2,
      (doubled) => `len=${doubled}`,
    )

    expectTypeOf(result).toEqualTypeOf<Promise<string>>()
    expect(await result).toBe('len=6')
  })

  test('rejects with a step rejection and skips subsequent steps', async () => {
    const error = new Error('failed')
    const rest = vi.fn<(value: never) => unknown>()

    await expect(flow('a', () => Promise.reject(error), rest)).rejects.toBe(error)
    expect(rest).not.toHaveBeenCalled()
  })
})

describe('tap', () => {
  test('calls the function with the value and passes the value on', () => {
    const seen = vi.fn<(text: string) => void>()
    const result = pipe(
      1,
      tap((value) => {
        seen(value.toFixed(1))
      }),
      (value) => value + 1,
    )

    expectTypeOf(result).toEqualTypeOf<number>()
    expect(seen).toHaveBeenCalledWith('1.0')
    expect(result).toBe(2)
  })

  test('awaits the promise returned by the function before the next step', async () => {
    const order: string[] = []
    const tapped = pipe(
      1,
      tap(
        () =>
          new Promise<void>((resolve) => {
            setTimeout(() => {
              order.push('tap')
              resolve()
            })
          }),
      ),
    )

    expectTypeOf(tapped).toEqualTypeOf<Promise<number>>()
    expect(
      await flow(tapped, (value) => {
        order.push('next')
        return value + 1
      }),
    ).toBe(2)
    expect(order).toEqual(['tap', 'next'])
  })

  test('types the step as value or promise when the callback returns any or unknown', () => {
    // oxlint-disable-next-line typescript/no-explicit-any -- testing the any return type branch
    expectTypeOf(tap<number, any>(() => undefined)).returns.toEqualTypeOf<
      number | Promise<number>
    >()
    expectTypeOf(tap<number, unknown>(() => undefined)).returns.toEqualTypeOf<
      number | Promise<number>
    >()
  })

  test('passes the value on directly when the callback returns a non-native thenable', () => {
    const settled = Promise.resolve()
    // oxlint-disable-next-line unicorn/no-thenable -- testing non-native thenable handling
    const thenable: PromiseLike<void> = { then: (onfulfilled) => settled.then(onfulfilled) }
    const result = pipe(
      1,
      tap(() => thenable),
    )

    expectTypeOf(result).toEqualTypeOf<number>()
    expect(result).toBe(1)
  })

  test('rejects with the rejection of the promise returned by the callback', async () => {
    const error = new Error('failed')

    await expect(
      flow(
        1,
        tap(() => Promise.reject(error)),
      ),
    ).rejects.toBe(error)
  })
})
