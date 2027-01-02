// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only
// For commercial licensing, contact: contact@shumoku.dev

import { describe, expect, it } from 'vitest'
import { toNetworkGraph } from '../../../models/network-model-graph.js'

describe('the drawn graph carries no observation metadata', () => {
  it('draws the attributes as facts and nothing of the observation record', () => {
    const graph = toNetworkGraph({
      config: {
        nodes: [{ id: 'core', label: 'Core', address: '10.0.0.1', sysName: 'core-rtr-01' }],
        links: [],
      },
    })
    const node = graph.nodes[0]
    expect(node?.annotations).toContainEqual({
      kind: 'address',
      label: 'Address',
      value: '10.0.0.1',
    })
    for (const key of ['identity', 'provenance', 'entityId', 'attachments', 'metadata']) {
      expect(node).not.toHaveProperty(key)
    }
    expect(graph).not.toHaveProperty('attachments')
    expect(graph).not.toHaveProperty('exclusions')
  })
})
