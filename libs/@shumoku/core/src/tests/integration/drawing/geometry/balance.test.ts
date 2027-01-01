// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only
// For commercial licensing, contact: contact@shumoku.dev

import { describe, expect, it } from 'vitest'
import { solveAxis } from '../../../../drawing/axis.js'
import { boundaryOf, drawNetwork } from '../../../../drawing/draw.js'
import { axesOf } from '../../../../drawing/geometry.js'
import { BALANCE_WEIGHT, balanceOf, headsOf } from '../../../../drawing/geometry/balance.js'
import { planningOf } from '../../../../drawing/geometry/testing.js'
import { testMetrics } from '../../../../drawing/testing/support.js'
import { sampleNetworkYaml } from '../../../../fixtures/index.js'
import { readNetworkModel } from '../../../../models/network-yaml.js'

const fan = `
nodes:
  - { id: wan, type: external }
  - { id: core }
  - { id: a }
  - { id: b }
  - { id: c }
links:
  - endpoints: [{ node: wan }, { node: core }]
  - endpoints: [{ node: core }, { node: a }]
  - endpoints: [{ node: core }, { node: b }]
  - endpoints: [{ node: core }, { node: c }]
`

describe('balanceOf', () => {
  it('draws the middle of every box to the middle of the one above it, weakly and in order', () => {
    const plan = planningOf(sampleNetworkYaml, boundaryOf(readNetworkModel(sampleNetworkYaml)))
    const { xAxis } = axesOf(plan)
    const { pair } = balanceOf(plan, xAxis)
    expect(pair).toHaveLength(plan.problem.above.length)
    expect(pair.length).toBeGreaterThan(0)
    for (const [k, p] of pair.entries()) {
      const above = plan.problem.above[k]
      expect(p.w).toBe(BALANCE_WEIGHT)
      expect(p.w).toBeLessThan(1)
      expect(p.i).toBe(xAxis.midRef(above?.upper ?? '').v)
      expect(p.j).toBe(xAxis.midRef(above?.lower ?? '').v)
    }
  })

  it('asks nothing of a network with no flow', () => {
    const plan = planningOf('nodes:\n  - { id: a }\n  - { id: b }\nlinks: []\n', [])
    const { xAxis } = axesOf(plan)
    expect(balanceOf(plan, xAxis).pair).toEqual([])
  })

  it('brings a parent to the mean of its children in the least squares', () => {
    // 0 is the parent, 1..3 the children held 10 apart and pinned by bounds
    const v = solveAxis({
      n: 4,
      sep: [],
      equal: [],
      pull: [
        { i: 1, t: 0, w: 1000 },
        { i: 2, t: 10, w: 1000 },
        { i: 3, t: 40, w: 1000 },
      ],
      pair: [1, 2, 3].map((j) => ({ i: 0, j, w: BALANCE_WEIGHT, d: 0 })),
      tolerance: 0.001,
    })
    expect(v[0]).toBeCloseTo(((v[1] ?? 0) + (v[2] ?? 0) + (v[3] ?? 0)) / 3, 1)
  })
})

describe('a parent over its children', () => {
  it('stands within the span of the children it hands over to', () => {
    const scene = drawNetwork(readNetworkModel(fan), { metrics: () => testMetrics })
    const mid = (id: string) => {
      const b = scene.nodes.find((n) => n.node.id === id)?.box
      return (b?.x ?? Number.NaN) + (b?.width ?? 0) / 2
    }
    const kids = ['a', 'b', 'c'].map(mid)
    expect(mid('core')).toBeGreaterThanOrEqual(Math.min(...kids) - 1e-6)
    expect(mid('core')).toBeLessThanOrEqual(Math.max(...kids) + 1e-6)
    expect(mid('wan')).toBeCloseTo(mid('core'), 1)
  })

  it('is drawn the same every time', () => {
    const draw = () =>
      JSON.stringify(drawNetwork(readNetworkModel(fan), { metrics: () => testMetrics }).nodes)
    expect(draw()).toBe(draw())
  })
})

describe('a switch over its access points', () => {
  // the uplink comes from far to the left; the switch still stands over its four access points
  const yaml = `
nodes:
  - { id: core, type: router }
  - { id: far, type: l2-switch }
  - { id: x1, type: server }
  - { id: x2, type: server }
  - { id: x3, type: server }
  - { id: sw, type: l2-switch }
  - { id: ap1, type: access-point }
  - { id: ap2, type: access-point }
  - { id: ap3, type: access-point }
  - { id: ap4, type: access-point }
links:
  - endpoints: [{ node: core, port: p1 }, { node: far, port: up }]
  - endpoints: [{ node: far, port: p1 }, { node: x1, port: e }]
  - endpoints: [{ node: far, port: p2 }, { node: x2, port: e }]
  - endpoints: [{ node: far, port: p3 }, { node: x3, port: e }]
  - endpoints: [{ node: core, port: p2 }, { node: sw, port: up }]
  - endpoints: [{ node: sw, port: e1 }, { node: ap1, port: up }]
  - endpoints: [{ node: sw, port: e2 }, { node: ap2, port: up }]
  - endpoints: [{ node: sw, port: e3 }, { node: ap3, port: up }]
  - endpoints: [{ node: sw, port: e4 }, { node: ap4, port: up }]
`
  it('stands centred over them, not over the first', () => {
    const scene = drawNetwork(readNetworkModel(yaml), { metrics: () => testMetrics })
    const mid = (id: string) => {
      const b = scene.nodes.find((n) => n.node.id === id)?.box
      return (b?.x ?? Number.NaN) + (b?.width ?? 0) / 2
    }
    const kids = ['ap1', 'ap2', 'ap3', 'ap4'].map(mid)
    const centre = kids.reduce((a, b) => a + b, 0) / kids.length
    expect(Math.abs(mid('sw') - centre)).toBeLessThan(10)
  })

  it('names only boxes over two or more ends of the flow as fan heads', () => {
    const above = [
      { upper: 'core', lower: 'far' },
      { upper: 'far', lower: 'x1' },
      { upper: 'far', lower: 'x2' },
      { upper: 'core', lower: 'sw' },
    ]
    expect([...headsOf({ above })]).toEqual(['far'])
  })
})

describe('a line down a column into a box that heads no fan', () => {
  it('still runs straight into it', () => {
    const yaml = `
nodes:
  - { id: r, type: router }
  - { id: a, type: l2-switch }
  - { id: b, type: l2-switch }
  - { id: c, type: server }
  - { id: d, type: server }
links:
  - endpoints: [{ node: r, port: p1 }, { node: a, port: up }]
  - endpoints: [{ node: a, port: p1 }, { node: b, port: up }]
  - endpoints: [{ node: b, port: p1 }, { node: c, port: e }]
  - endpoints: [{ node: r, port: p2 }, { node: d, port: e }]
  - endpoints: [{ node: a, port: p2 }, { node: d, port: e2 }]
`
    const scene = drawNetwork(readNetworkModel(yaml), { metrics: () => testMetrics })
    const w = scene.wires.find((x) => x.link.from.node === 'r' && x.link.to.node === 'd')
    const xs = w?.points.map((p) => p.x) ?? []
    expect(xs.length).toBeGreaterThan(1)
    for (const x of xs) expect(x).toBeCloseTo(xs[0] ?? Number.NaN, 6)
  })
})

describe('a box hanging from one with an unrelated neighbour', () => {
  it('stands under what it hangs from, whatever the order of the frame put it after', () => {
    const yaml = `
nodes:
  - { id: sw, type: router }
  - { id: host, type: l2-switch }
  - { id: other, type: server }
  - { id: guest, type: server }
links:
  - endpoints: [{ node: sw, port: p1 }, { node: host, port: e1 }]
  - endpoints: [{ node: sw, port: p2 }, { node: other, port: e1 }]
  - endpoints: [{ node: host, port: e2 }, { node: guest, port: e1 }]
`
    const model = readNetworkModel(yaml)
    // the frame's order names the hanging box after the neighbour it has nothing to do with
    const order = { '': ['sw', 'host', 'other', 'guest'] }
    const scene = drawNetwork(
      { ...model, drawing: { ...model.drawing, order } },
      { metrics: () => testMetrics },
    )
    const w = scene.wires.find((x) => x.link.from.node === 'host' && x.link.to.node === 'guest')
    const xs = w?.points.map((p) => p.x) ?? []
    expect(xs.length).toBeGreaterThan(1)
    for (const x of xs) expect(x).toBeCloseTo(xs[0] ?? Number.NaN, 6)
  })
})
