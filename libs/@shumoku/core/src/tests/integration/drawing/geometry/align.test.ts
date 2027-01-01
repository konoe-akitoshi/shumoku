// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only
// For commercial licensing, contact: contact@shumoku.dev

import { describe, expect, it } from 'vitest'
import { axesOf } from '../../../../drawing/geometry.js'
import { alignDown } from '../../../../drawing/geometry/align.js'
import { frameSpans, shortOf, solveCompact, systemOf } from '../../../../drawing/geometry/system.js'
import { planningOf } from '../../../../drawing/geometry/testing.js'
import { layWidths, stepsOf } from '../../../../drawing/geometry/widths.js'
import { ledgerOf } from '../../../../drawing/ledger.js'
import { randomYaml } from '../../../../drawing/testing/random.js'
import { generatedYaml } from '../../../../drawing/testing/support.js'
import { sampleNetworkYaml } from '../../../../fixtures/index.js'

const networks: [string, string, string[]][] = [
  ['sample', sampleNetworkYaml, []],
  ['gen:30', generatedYaml(30), ['top']],
  ...[1, 2, 3].map((seed): [string, string, string[]] => [
    `random:${seed}`,
    randomYaml(seed),
    ['top'],
  ]),
]

describe('aligning lines down the ranks', () => {
  it.each(networks)(
    '%s: breaks no separation and holds every equality it chose',
    (_n, yaml, bd) => {
      const plan = planningOf(yaml, bd)
      const { xAxis } = axesOf(plan)
      const sys = systemOf(xAxis, layWidths(plan, xAxis))
      const held = ledgerOf(sys.n, sys.sep, sys.equal)
      const straight = alignDown(plan, xAxis, stepsOf(plan), held)
      const xValues = solveCompact(plan, sys, frameSpans(plan, xAxis), [], {
        equal: straight,
      })
      expect(shortOf(plan, sys, xValues)).toBe(0)
      for (const eq of straight)
        expect(Math.abs((xValues[eq.j] ?? 0) - (xValues[eq.i] ?? 0) - eq.d)).toBeLessThan(
          plan.tolerance,
        )
    },
  )

  it('chooses at least one equality where a chain of single links runs down', () => {
    const plan = planningOf(generatedYaml(30), ['top'])
    const { xAxis } = axesOf(plan)
    const sys = systemOf(xAxis, layWidths(plan, xAxis))
    const held = ledgerOf(sys.n, sys.sep, sys.equal)
    expect(alignDown(plan, xAxis, stepsOf(plan), held).length).toBeGreaterThan(0)
  })
})
