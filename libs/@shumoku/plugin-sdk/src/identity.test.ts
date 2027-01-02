// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only
// For commercial licensing, contact: contact@shumoku.dev

import { describe, expect, it } from 'vitest'
import { nodeIdentityQuality, portIdentityQuality } from './identity.js'

describe('identity quality', () => {
  it('node: chassisId + address = stable', () => {
    expect(nodeIdentityQuality({ chassisId: 'a', address: '10.0.0.1' })).toBe('stable')
  })

  it('node: chassisId alone = weak', () => {
    expect(nodeIdentityQuality({ chassisId: 'a' })).toBe('weak')
  })

  it('node: undefined identity = unbound', () => {
    expect(nodeIdentityQuality(undefined)).toBe('unbound')
  })

  it('port: name + ifIndex = stable', () => {
    expect(portIdentityQuality({ name: 'Gi0/1', ifIndex: 1 })).toBe('stable')
  })

  it('port: ifIndex alone = weak', () => {
    expect(portIdentityQuality({ name: '', ifIndex: 1 })).toBe('weak')
  })
})
