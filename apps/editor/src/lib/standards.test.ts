// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only
// For commercial licensing, contact: contact@shumoku.dev

import { describe, expect, it } from 'vitest'
import {
  cableGradesForStandard,
  cableVariantsForPlug,
  defaultCableGrade,
  formatReachMeters,
  groupCableVariants,
  mediumFromGrade,
  plugProfileForStandard,
  plugProfilesForConnectors,
  reachForLink,
} from './standards.js'

describe('standards UI helpers', () => {
  it('computes grade-adjusted reach and falls back to maxReach_m', () => {
    expect(reachForLink('10GBASE-T', 'cat6')).toBe(55)
    expect(reachForLink('10GBASE-T', 'cat6a')).toBe(100)
    expect(reachForLink('10GBASE-SR', 'om3')).toBe(300)
    expect(reachForLink('10GBASE-SR', 'om4')).toBe(400)
    expect(reachForLink('10GBASE-SR', undefined)).toBe(400)
    expect(reachForLink('UNKNOWN', undefined)).toBeUndefined()
  })

  it('formats reach meters and kilometers', () => {
    expect(formatReachMeters(100)).toBe('100 m')
    expect(formatReachMeters(1000)).toBe('1 km')
    expect(formatReachMeters(10_000)).toBe('10 km')
    expect(formatReachMeters(1500)).toBe('1.5 km')
  })

  it('filters plug profiles by port connectors', () => {
    const rj45 = plugProfilesForConnectors(['rj45'], ['rj45'])
    expect(rj45.map((p) => p.cage)).toEqual(['rj45'])

    const sfpPlus = plugProfilesForConnectors(['sfp+'], undefined)
    expect(sfpPlus.map((p) => p.cage)).toEqual(['sfp+'])

    const all = plugProfilesForConnectors(undefined, undefined)
    expect(all.map((p) => p.cage)).toContain('rj45')
    expect(all.map((p) => p.cage)).toContain('sfp+')
  })

  it('lists and groups cable variants for a plug profile', () => {
    const plug = plugProfileForStandard('10GBASE-SR')
    expect(plug).toEqual({ id: 'sfp+', cage: 'sfp+', label: 'SFP+' })
    if (!plug) return

    const variants = cableVariantsForPlug(plug)
    expect(variants.map((v) => v.standard)).toEqual([
      '10GBASE-SR',
      '10GBASE-LR',
      '10GBASE-CR',
      '10G-AOC',
    ])

    const grouped = groupCableVariants(variants)
    expect(grouped.map((g) => g.group)).toEqual(['fiber-mm', 'fiber-sm', 'dac', 'aoc'])
  })

  it('derives cable grades and defaults by standard', () => {
    expect(cableGradesForStandard('10GBASE-T').map((g) => g.value)).toEqual([
      'cat5e',
      'cat6',
      'cat6a',
      'cat7',
      'cat8',
    ])
    expect(defaultCableGrade('10GBASE-T')).toBe('cat6a')
    expect(defaultCableGrade('2.5GBASE-T')).toBe('cat6')
    expect(defaultCableGrade('1000BASE-T')).toBe('cat5e')
    expect(defaultCableGrade('10GBASE-SR')).toBe('om3')
    expect(defaultCableGrade('10GBASE-LR')).toBe('os2')
    expect(cableGradesForStandard('10GBASE-CR')).toEqual([])
    expect(defaultCableGrade('10GBASE-CR')).toBeUndefined()
  })

  it('maps cable grades to medium kinds', () => {
    expect(mediumFromGrade('cat6a')).toBe('twisted-pair')
    expect(mediumFromGrade('om4')).toBe('fiber-mm')
    expect(mediumFromGrade('os2')).toBe('fiber-sm')
    expect(mediumFromGrade('dac')).toBe('dac')
    expect(mediumFromGrade('aoc')).toBe('aoc')
    expect(mediumFromGrade(undefined)).toBeUndefined()
  })
})
