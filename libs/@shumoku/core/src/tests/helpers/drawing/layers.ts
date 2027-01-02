// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only
// For commercial licensing, contact: contact@shumoku.dev

import { basisOf } from '../../../drawing/layers/basis.js'
import { judgeOf } from '../../../drawing/layers/cost.js'
import { linesOf } from '../../../drawing/layers/lines.js'
import { portGroupsOf } from '../../../drawing/layers/ports.js'
import { startOf } from '../../../drawing/layers/start.js'
import type { Lookup } from '../../../drawing/layers/types.js'
import { type Hints, ranksOf } from '../../../drawing/ranks.js'
import { problemOf } from './index.js'

/**
 * The inputs of the sub-stages of `layersOf`, made by the stages before them on a real network,
 * so that a test of one sub-stage does not build a context by hand.
 */
export function layerStagesOf(
  yaml: string,
  boundary: string[],
  hints: Pick<Hints, 'order' | 'members'> = {},
) {
  const problem = problemOf(yaml, boundary)
  const ranks = ranksOf(problem)
  const basis = basisOf(problem, ranks, hints)
  const wires = linesOf(basis)
  const lookup: Lookup = { ...basis, ...wires, ...portGroupsOf(basis, wires) }
  const initial = startOf(lookup)
  return { lookup, initial, judge: judgeOf(lookup, initial) }
}
