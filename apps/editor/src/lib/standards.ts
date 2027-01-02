// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only
// For commercial licensing, contact: contact@shumoku.dev

/**
 * Editor-only cable/plug UI helpers built on top of `@shumoku/core`'s
 * `STANDARD_SPECS` registry.
 */

import {
  type CableGrade,
  type CableMedium,
  type EthernetStandard,
  getStandardSpec,
  type PortConnector,
  STANDARD_SPECS,
  type StandardSpec,
} from '@shumoku/core'

/** Ordered list of recognized standard ids — useful for UI dropdowns. */
export const KNOWN_STANDARDS: readonly EthernetStandard[] = Object.keys(
  STANDARD_SPECS,
) as EthernetStandard[]

/**
 * Effective reach in meters for a link, accounting for the cable grade.
 * Falls back to the standard's `maxReach_m` when the grade isn't set or
 * isn't in the registry's per-grade table.
 */
export function reachForLink(
  standard: EthernetStandard | undefined,
  cableCategory: string | undefined,
): number | undefined {
  const spec = getStandardSpec(standard)
  if (!spec) return undefined
  if (cableCategory) {
    const override = spec.reachByGrade?.[cableCategory.toLowerCase()]
    if (override !== undefined) return override
  }
  return spec.maxReach_m
}

// ============================================================================
// Cascading-select helpers (UI consumers — connections form / LinkProperties)
// ============================================================================

export type StandardCableGroup = 'twisted-pair' | 'fiber-mm' | 'fiber-sm' | 'dac' | 'aoc' | 'other'

/** Human-friendly group labels for the cascading standard picker. */
export const STANDARD_GROUP_LABELS: Record<StandardCableGroup, string> = {
  'twisted-pair': 'Twisted-pair',
  'fiber-mm': 'Multimode fiber',
  'fiber-sm': 'Single-mode fiber',
  dac: 'DAC',
  aoc: 'AOC',
  other: 'Other',
}

/** Display order for the groups (top → bottom). */
export const STANDARD_GROUP_ORDER: readonly StandardCableGroup[] = [
  'twisted-pair',
  'fiber-mm',
  'fiber-sm',
  'dac',
  'aoc',
  'other',
]

export function classifyStandardGroup(spec: StandardSpec): StandardCableGroup {
  if (spec.cableKind === 'twisted-pair') return 'twisted-pair'
  if (spec.cableKind === 'fiber') {
    return spec.fiberMode === 'singlemode' ? 'fiber-sm' : 'fiber-mm'
  }
  if (spec.cableKind === 'dac') return 'dac'
  if (spec.cableKind === 'aoc') return 'aoc'
  return 'other'
}

/** Format a meters value for UI display (1000+ → km). */
export function formatReachMeters(m: number): string {
  if (m >= 1000) {
    const km = m / 1000
    return `${Number.isInteger(km) ? km : km.toFixed(1)} km`
  }
  return `${m} m`
}

/**
 * Whether the port's connector list can host a cable that requires
 * `required`. Empty/undefined list is treated permissively (unknown
 * port → host anything) so the editor's standard picker still produces
 * options for ad-hoc nodes without catalog data.
 */
function connectorsHostStandard(
  connectors: readonly string[] | undefined,
  required: string,
): boolean {
  if (!connectors || connectors.length === 0) return true
  const want = required.toLowerCase()
  return connectors.some((c) => c.toLowerCase() === want)
}

// ============================================================================
// Two-step cascade: Plug profile → Cable variant
// ============================================================================

/**
 * A "plug profile" is the cage form factor — RJ45 / SFP / SFP+ / etc.
 * It's purely the *shape* the cable plugs into. Speed lives downstream
 * (in the cable choice) because:
 *   - For RJ45, speed is decided by the cable category and link
 *     auto-negotiation; the plug itself doesn't pin it.
 *   - For SFP-family cages, the same physical cage hosts multiple
 *     transceiver speeds (e.g. SFP+ slot accepts SFP+ at 10G but is
 *     backward-compatible with SFP 1G modules).
 */
export interface PlugProfile {
  /** Stable id (= cage value). Used as select value. */
  id: string
  cage: PortConnector
  /** Display label, e.g. "RJ45" or "SFP+". */
  label: string
}

function makePlugProfile(cage: PortConnector): PlugProfile {
  return {
    id: cage,
    cage,
    label: cage.toUpperCase(),
  }
}

/**
 * Plug profiles compatible with the given port connectors. Empty
 * arrays are permissive (return all plugs); multi-connector combo
 * ports return the union of compatible plugs.
 */
export function plugProfilesForConnectors(
  fromConnectors: readonly string[] | undefined,
  toConnectors: readonly string[] | undefined,
): PlugProfile[] {
  const seen = new Set<string>()
  const out: PlugProfile[] = []
  for (const name of KNOWN_STANDARDS) {
    const spec = STANDARD_SPECS[name]
    if (!spec) continue
    if (!connectorsHostStandard(fromConnectors, spec.cage)) continue
    if (!connectorsHostStandard(toConnectors, spec.cage)) continue
    if (seen.has(spec.cage)) continue
    seen.add(spec.cage)
    out.push(makePlugProfile(spec.cage))
  }
  return out
}

/**
 * A cable variant — the IEEE standard plus a short label. Speed and
 * medium are already readable from the standard name (10GBASE-SR =
 * SFP+ multimode 10G); the optgroup conveys medium kind.
 */
export interface CableVariant {
  standard: EthernetStandard
  spec: StandardSpec
  /** Display label, e.g. "10GBASE-SR". */
  label: string
  /** Cable kind grouping (for sectioned dropdown). */
  group: StandardCableGroup
}

/**
 * Cable variants for a plug — all standards reachable through that
 * cage form factor, ordered by speed. For RJ45 this includes 10M /
 * 100M / 1G / 2.5G / 5G / 10G; for SFP+ it includes SR / LR / CR / AOC.
 */
export function cableVariantsForPlug(plug: PlugProfile): CableVariant[] {
  const result: CableVariant[] = []
  for (const name of KNOWN_STANDARDS) {
    const spec = STANDARD_SPECS[name]
    if (!spec) continue
    if (spec.cage !== plug.cage) continue
    // Standard name encodes speed and medium already; the optgroup
    // groups by cable kind. Reach is shown in StandardImpliedBlock
    // after selection — keep the dropdown label tight.
    result.push({
      standard: name,
      spec,
      label: name,
      group: classifyStandardGroup(spec),
    })
  }
  result.sort((a, b) => a.spec.speedBps - b.spec.speedBps)
  return result
}

/** Group cable variants by `cableKind` for sectioned `<optgroup>` rendering. */
export function groupCableVariants(
  variants: readonly CableVariant[],
): Array<{ group: StandardCableGroup; label: string; variants: CableVariant[] }> {
  const buckets = new Map<StandardCableGroup, CableVariant[]>()
  for (const v of variants) {
    const list = buckets.get(v.group) ?? []
    list.push(v)
    buckets.set(v.group, list)
  }
  const result: Array<{ group: StandardCableGroup; label: string; variants: CableVariant[] }> = []
  for (const group of STANDARD_GROUP_ORDER) {
    const bucket = buckets.get(group)
    if (bucket && bucket.length > 0) {
      result.push({ group, label: STANDARD_GROUP_LABELS[group], variants: bucket })
    }
  }
  return result
}

/** Resolve a standard to its plug profile (for prefilling the plug select). */
export function plugProfileForStandard(
  standard: EthernetStandard | undefined,
): PlugProfile | undefined {
  const spec = getStandardSpec(standard)
  if (!spec) return undefined
  return makePlugProfile(spec.cage)
}

/**
 * Cable grade option — the third step of the cascade. For twisted-pair
 * this is the cable category (Cat5e/6/6a/…), for fiber it's the OM/OS
 * grade. DAC/AOC are passive cable assemblies with no separate grade.
 */
export interface CableGradeOption {
  /** Stored in `Link.cable.category`. */
  value: CableGrade
  /** Display label. */
  label: string
}

/**
 * Cable grades available given the link's standard. Returns an empty
 * array when grade isn't a meaningful axis (DAC / AOC) — the UI hides
 * the third select in that case.
 */
export function cableGradesForStandard(standard: EthernetStandard | undefined): CableGradeOption[] {
  const spec = getStandardSpec(standard)
  if (!spec) return []
  if (spec.cableKind === 'twisted-pair') {
    return [
      { value: 'cat5e', label: 'Cat5e' },
      { value: 'cat6', label: 'Cat6' },
      { value: 'cat6a', label: 'Cat6a' },
      { value: 'cat7', label: 'Cat7' },
      { value: 'cat8', label: 'Cat8' },
    ]
  }
  if (spec.cableKind === 'fiber') {
    if (spec.fiberMode === 'multimode') {
      return [
        { value: 'om3', label: 'OM3' },
        { value: 'om4', label: 'OM4' },
        { value: 'om5', label: 'OM5' },
      ]
    }
    if (spec.fiberMode === 'singlemode') {
      return [
        { value: 'os1', label: 'OS1' },
        { value: 'os2', label: 'OS2' },
      ]
    }
  }
  // DAC / AOC are passive assemblies — no grade axis.
  return []
}

/**
 * Default grade for a freshly-picked standard. Used when the user
 * picks/changes the cable medium and we want the third select to land
 * on a sensible value rather than empty.
 */
export function defaultCableGrade(standard: EthernetStandard | undefined): CableGrade | undefined {
  const spec = getStandardSpec(standard)
  if (!spec) return undefined
  if (spec.cableKind === 'twisted-pair') {
    if (spec.speedBps >= 10_000_000_000) return 'cat6a'
    if (spec.speedBps >= 2_500_000_000) return 'cat6'
    return 'cat5e'
  }
  if (spec.cableKind === 'fiber' && spec.fiberMode === 'multimode') return 'om3'
  if (spec.cableKind === 'fiber' && spec.fiberMode === 'singlemode') return 'os2'
  return undefined
}

/**
 * Derive the cable medium kind from a `CableGrade`. Twisted-pair
 * categories map to twisted-pair, OM3/4/5 → multi-mode fiber, OS1/2 →
 * single-mode fiber, DAC and AOC are their own mediums.
 */
export function mediumFromGrade(grade: CableGrade | undefined): CableMedium | undefined {
  if (!grade) return undefined
  switch (grade) {
    case 'cat5e':
    case 'cat6':
    case 'cat6a':
    case 'cat7':
    case 'cat8':
      return 'twisted-pair'
    case 'om3':
    case 'om4':
    case 'om5':
      return 'fiber-mm'
    case 'os1':
    case 'os2':
      return 'fiber-sm'
    case 'dac':
      return 'dac'
    case 'aoc':
      return 'aoc'
  }
}
