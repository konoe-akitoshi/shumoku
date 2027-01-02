// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only
// For commercial licensing, contact: contact@shumoku.dev

import { planOf } from '../../../drawing/geometry/plan.js'
import { layoutParts } from '../../../drawing/layout.js'
import { networkOf, testMetrics } from './index.js'

/** The plan `placeAll` makes, from the stages before it, on a real network. */
export function planningOf(yaml: string, boundary: string[]) {
  const { network, structure } = networkOf(yaml, boundary)
  const parts = layoutParts(network, structure, testMetrics)
  return planOf(parts.problem, parts.ranks, parts.layers, parts.corridors, parts.tracks)
}
