// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only
// For commercial licensing, contact: contact@shumoku.dev

import { describe, expect, it } from 'vitest'
import { goldenCases as cases, sceneOf, sceneSummary } from '../../src/drawing/testing/cases.js'

/**
 * The whole drawing of a fixed set of networks, pinned. A change that moves any box or line fails
 * here, which is the point of a pass that must not change the output; when the change is meant,
 * the snapshot is accepted with `vitest -u`. Next to the hash of the full scene are a few plain
 * numbers, so that a failure says roughly what moved.
 */

describe('the drawing of fixed networks', () => {
  it.each(cases)('%s', (_name, yaml, boundary) => {
    expect(sceneSummary(sceneOf(yaml, boundary))).toMatchSnapshot()
  })

  // a fallback taken on a fixed network is a change to look at, not a drawing to accept
  it.each(cases)('%s draws everything it is asked to', (_name, yaml, boundary) => {
    expect(sceneOf(yaml, boundary).issues).toBeUndefined()
  })
})
