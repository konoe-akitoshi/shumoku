// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only
// For commercial licensing, contact: contact@shumoku.dev

import { describe, expect, it } from 'vitest'
import { slotOf } from '../../../drawing/ground.js'
import {
  above,
  below,
  clearance,
  flowRoom,
  inflate,
  keepOff,
  keepsOf,
  pitchOf,
  snapOf,
  twin,
  whiteOf,
} from '../../../drawing/kin.js'
import type { Metrics } from '../../../drawing/metrics.js'
import { type Line, readProblem } from '../../../drawing/problem.js'
import { narrowest } from '../../../drawing/testing/report.js'
import { networkOf, testMetrics } from '../../../drawing/testing/support.js'
import { joinKey } from '../../../structure/keys.js'

const line = (id: string, a: string, b: string, width = 0): Line => ({
  id,
  link: { from: { node: a, port: '' }, to: { node: b, port: '' } },
  a: { item: a },
  b: { item: b },
  stroke: width,
  family: joinKey([a, b].sort()),
  role: 'oriented',
  flow: 'level',
})

/** A white of 1 for twins and 11 for the rest; a port slot of 20 over the labels. */
const metrics: Metrics = { ...testMetrics, stroke: 1, gapApart: 11 }

describe('twin', () => {
  it('is two lines between the same two items, whichever way round they run', () => {
    expect(twin(line('p', 'a', 'b'), line('q', 'a', 'b'))).toBe(true)
    expect(twin(line('p', 'a', 'b'), line('q', 'b', 'a'))).toBe(true)
  })

  it('is not two lines that part at either end', () => {
    expect(twin(line('p', 'a', 'b'), line('q', 'a', 'c'))).toBe(false)
    expect(twin(line('p', 'a', 'b'), line('q', 'c', 'b'))).toBe(false)
    expect(twin(line('p', 'a', 'a'), line('q', 'a', 'b'))).toBe(false)
  })
})

describe('pitchOf', () => {
  it('is the ground of each line, and a white between the grounds of lines that part', () => {
    const p = line('p', 'a', 'b', 4)
    const q = line('q', 'a', 'b', 2)
    const r = line('r', 'a', 'c', 2)
    expect(pitchOf(metrics, p, q)).toBe(4 + 2)
    expect(pitchOf(metrics, p, r)).toBe(11 + 4 + 2)
  })

  it('is symmetric', () => {
    const p = line('p', 'a', 'b', 5)
    const q = line('q', 'a', 'c', 1)
    expect(pitchOf(metrics, p, q)).toBe(pitchOf(metrics, q, p))
  })
})

describe('a line is read with its width and family', () => {
  it('takes the width from the metrics once, when the problem is read', () => {
    const { network, structure } = networkOf(
      'nodes:\n  - { id: a }\n  - { id: b }\nlinks:\n  - { endpoints: [{ node: a }, { node: b }] }\n',
      [],
    )
    const read = readProblem(network, structure, {
      ...testMetrics,
      line: () => 7,
    })
    expect(read.lines.map((l) => l.stroke)).toEqual([7])
  })
})

describe('a port slot', () => {
  it('is the white and the line itself where the line is thin', () => {
    expect(slotOf(metrics, [line('p', 'a', 'b', 1)])).toBe(metrics.gapApart + 2)
  })

  it('is widened by a wide line at the port, with the white off its neighbour', () => {
    expect(slotOf(metrics, [line('p', 'a', 'b', 1), line('w', 'a', 'c', 40)])).toBe(11 + 2 * 40)
  })

  it('is widened by the wide line of its own box only', () => {
    const { network, structure } = networkOf(
      'nodes:\n  - { id: a }\n  - { id: b }\n  - { id: c }\n  - { id: d }\nlinks:\n  - { endpoints: [{ node: a }, { node: b }] }\n  - { endpoints: [{ node: c }, { node: d }] }\n',
      [],
    )
    const read = readProblem(network, structure, {
      ...testMetrics,
      line: (l) => {
        const width = l.from.node === 'a' ? 60 : 1
        return width
      },
    })
    expect(read.slots.get('a')).toBe(testMetrics.gapApart + 2 * 60)
    expect(read.slots.get('c')).toBe(testMetrics.gapApart + 2)
  })
})

describe('keepOff', () => {
  it('is a lead-out from a side with a port and a white from one without', () => {
    expect(keepOff(metrics, true)).toBe(metrics.leadOut)
    expect(keepOff(metrics, false)).toBe(metrics.gapApart)
  })
})

describe('a corridor of lines of different widths', () => {
  it('asks for the gaps between neighbours, the white from each box, and the ground of the outer ones', () => {
    const lines = new Map<string, Line>([
      ['p', line('p', 'a', 'b', 2)],
      ['q', line('q', 'a', 'b', 4)],
      ['r', line('r', 'c', 'd', 6)],
    ])
    const keeps = keepsOf(metrics, (id) => lines.get(String(id)))
    const runs = [
      { line: 'p', at: 40, from: 0, to: 100 },
      { line: 'q', at: 50, from: 0, to: 100 },
      { line: 'r', at: 60, from: 0, to: 100 },
    ]
    const boxes = [
      { x: 0, y: 0, width: 100, height: 10 },
      { x: 0, y: 100, width: 100, height: 10 },
    ]
    const c = narrowest(
      runs[0] ?? { line: '', at: 0, from: 0, to: 0 },
      runs,
      boxes,
      true,
      keeps,
      () => 11,
    )
    // p-q are twins (2 + 4), q-r are strangers (11 + 4 + 6), 11 from each box, the ground of 2 and of 6
    expect(c?.need).toBeCloseTo(6 + 21 + 11 + 2 + 11 + 6)
  })
})

describe('the rest of what a line keeps', () => {
  const m: Metrics = { ...testMetrics, stroke: 1, gapApart: 11, leadOut: 30 }

  it('keeps a white off a card, a lead-out where ports leave it', () => {
    expect(whiteOf(m)).toBe(11)
    expect(keepOff(m, false)).toBe(11)
    expect(keepOff(m, true)).toBe(30)
    expect(clearance(m, true)).toBe(30 - 11)
    expect(clearance(m, false)).toBe(0)
    expect(inflate(m)).toBe(whiteOf(m))
  })

  it('has a flow between two items hold a lead-out off each and one white', () => {
    expect(flowRoom(m)).toBe(2 * 30 + 11)
  })

  it('snaps at a quarter of the white between twins (under the half that is the bound)', () => {
    expect(snapOf(m)).toBe(0.25)
  })

  it('puts the centre of a line its off and half its width from the edge, on either side', () => {
    expect(above(100, 11, 2)).toBe(113)
    expect(below(100, 11, 2)).toBe(87)
  })
})
