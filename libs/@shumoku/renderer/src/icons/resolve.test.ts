// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only
// For commercial licensing, contact: contact@shumoku.dev

import { DeviceType } from '@shumoku/core'
import { describe, expect, it } from 'vitest'
import { getDeviceIcon } from './generated-icons.js'
import { classifyIcon, resolveIcon } from './resolve.js'

describe('classifyIcon', () => {
  it('resolves device:<type> tokens to the bundled device icon SVG', () => {
    const icon = classifyIcon(`device:${DeviceType.L2Switch}`)
    expect(icon).toEqual({ kind: 'inline', svg: getDeviceIcon(DeviceType.L2Switch) })
  })

  it('returns null for an unknown device:<type> token', () => {
    expect(classifyIcon('device:not-a-device')).toBeNull()
  })

  it('classifies inline SVG and URLs', () => {
    expect(classifyIcon('<path d="M0 0"/>')).toEqual({ kind: 'inline', svg: '<path d="M0 0"/>' })
    expect(classifyIcon('https://example.com/icon.svg')).toEqual({
      kind: 'url',
      url: 'https://example.com/icon.svg',
    })
  })
})

describe('resolveIcon', () => {
  it('uses a device:<type> token on spec.icon without requiring spec.type', () => {
    const icon = resolveIcon({ kind: 'hardware', vendor: 'allied', icon: 'device:l2-switch' })
    expect(icon).toEqual({ kind: 'inline', svg: getDeviceIcon(DeviceType.L2Switch) })
  })

  it('falls back to spec.type when a device:<type> token is unknown', () => {
    const icon = resolveIcon({
      kind: 'hardware',
      type: DeviceType.Router,
      icon: 'device:unknown',
    })
    expect(icon).toEqual({ kind: 'inline', svg: getDeviceIcon(DeviceType.Router) })
  })
})
