// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only
// For commercial licensing, contact: contact@shumoku.dev

import { describe, expect, it } from 'vitest'
import { normalizeInterfaceName } from './interface-name.js'

describe('normalizeInterfaceName with a prefix no synonym names', () => {
  it('splits the letters from the numbers', () => {
    expect(normalizeInterfaceName('xyz-1/2')).toMatchObject({ prefix: 'xyz-', numbers: [1, 2] })
  })

  it('leaves a name with a line break after its letters unsplit', () => {
    expect(normalizeInterfaceName('xyz1\n2')).toMatchObject({ prefix: 'xyz1\n2', numbers: [] })
  })
})
