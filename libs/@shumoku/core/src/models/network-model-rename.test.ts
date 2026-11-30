// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only
// For commercial licensing, contact: contact@shumoku.dev

import { describe, expect, it } from 'vitest'
import type { NetworkModel, ObservationLayer } from './network-model.js'
import { renameElements } from './network-model-rename.js'

const model: NetworkModel = {
  config: {
    nodes: [{ id: 'core' }, { id: 'vm', host: 'core' }, { id: 'b' }, { id: 'E-b' }],
    links: [{ id: 'l1', endpoints: [{ node: 'core', port: 'p1' }, { node: 'b' }] }],
    redundancy: [{ id: 'pair', nodes: ['core', 'b'] }],
    segments: [{ id: 'v10', addresses: { core: '10.0.0.1', pair: '10.0.0.3' } }],
  },
  drawing: {
    nodes: { core: { icon: 'x' } },
    links: { l1: { label: 'uplink' } },
    order: { '': ['b', 'core', 'pair'] },
  },
}
const observation: ObservationLayer = {
  nodes: { core: { vendorIds: { nb: '1' } } },
  links: { l1: {} },
}

describe('renameElements', () => {
  it('renames a node and a link everywhere they are named', () => {
    const renamed = renameElements(model, observation, {
      nodes: new Map([['core', 'E-core']]),
      links: new Map([['l1', 'E-l1']]),
    })
    const c = renamed.model.config
    expect(c.nodes.map((n) => n.id)).toEqual(['E-core', 'vm', 'b', 'E-b'])
    expect(c.nodes[1]?.host).toBe('E-core')
    expect(c.links[0]?.id).toBe('E-l1')
    expect(c.links[0]?.endpoints[0]).toEqual({ node: 'E-core', port: 'p1' })
    expect(c.redundancy?.[0]?.nodes).toEqual(['E-core', 'b'])
    expect(c.segments?.[0]?.addresses).toEqual({ 'E-core': '10.0.0.1', pair: '10.0.0.3' })
    expect(renamed.model.drawing?.nodes).toEqual({ 'E-core': { icon: 'x' } })
    expect(renamed.model.drawing?.links).toEqual({ 'E-l1': { label: 'uplink' } })
    expect(renamed.model.drawing?.order).toEqual({ '': ['b', 'E-core', 'pair'] })
    expect(Object.keys(renamed.observation.nodes ?? {})).toEqual(['E-core'])
    expect(Object.keys(renamed.observation.links ?? {})).toEqual(['E-l1'])
  })

  it('does not take an id another element already has', () => {
    const renamed = renameElements(model, observation, {
      nodes: new Map([['b', 'E-b']]),
      links: new Map(),
    })
    expect(renamed.model.config.nodes.map((n) => n.id)).toEqual(['core', 'vm', 'b', 'E-b'])
  })

  it('never leaves two elements with one id, judged on the ids they end with', () => {
    // A→B rests on B moving to E, which E holds: both are dropped, not just the second
    const chain = renameElements(model, observation, {
      nodes: new Map([
        ['core', 'b'],
        ['b', 'E-b'],
      ]),
      links: new Map(),
    })
    const ids = chain.model.config.nodes.map((n) => n.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids).toEqual(['core', 'vm', 'b', 'E-b'])

    // two nodes wanting one id: the first in the list takes it
    const both = renameElements(model, observation, {
      nodes: new Map([
        ['core', 'X'],
        ['vm', 'X'],
      ]),
      links: new Map(),
    })
    expect(both.model.config.nodes.map((n) => n.id)).toEqual(['X', 'vm', 'b', 'E-b'])
  })

  it('leaves the model as it is when nothing is renamed', () => {
    const renamed = renameElements(model, observation, { nodes: new Map(), links: new Map() })
    expect(renamed.model).toBe(model)
  })
})
