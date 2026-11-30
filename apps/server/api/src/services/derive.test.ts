// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only

import {
  type DrawingScene,
  type NetworkModel,
  type SourceNetwork,
  toNetworkGraph,
} from '@shumoku/core'
import { drawNetworkScene, layoutNetwork } from '@shumoku/renderer/static'
import { describe, expect, it } from 'vitest'
import { derive } from './derive.js'

const project: NetworkModel = {
  config: {
    groups: [{ id: 'floor' }],
    nodes: [
      { id: 'core', type: 'router' },
      { id: 'sw1', group: 'floor' },
      { id: 'sw2', group: 'floor' },
      { id: 'sw3', group: 'floor' },
    ],
    links: [
      { endpoints: [{ node: 'core' }, { node: 'sw1' }] },
      { endpoints: [{ node: 'core' }, { node: 'sw2' }] },
      { endpoints: [{ node: 'core' }, { node: 'sw3' }] },
    ],
  },
}

/** The picture alone: where each box and line is. The merge adds provenance to the node objects. */
const pictureOf = (scene: DrawingScene) => ({
  nodes: scene.nodes.map((n) => [n.node.id, n.box]),
  groups: scene.groups.map((g) => [g.group.id, g.box]),
  wires: scene.wires.map((w) => w.points),
  bounds: scene.bounds,
})

describe('derive', () => {
  it('draws a model with the order a person chose, as the Editor draws it', () => {
    // the Editor's own picture: layoutNetwork(model) with the model's drawing.order
    const plain = layoutNetwork(project)
    const floor = plain.arrangement.frames.floor?.map((p) => p.id) ?? []
    const order = { floor: [...floor].reverse() }
    const hinted: NetworkModel = { ...project, drawing: { order } }
    const editor = layoutNetwork(hinted)
    expect(editor.arrangement.frames.floor?.map((p) => p.id)).toEqual(order.floor)
    expect(pictureOf(editor.scene)).not.toEqual(pictureOf(plain.scene))

    // the Server's bake of the same model, through the merge
    const contribution: SourceNetwork = { network: hinted.config, drawing: hinted.drawing }
    const baked = derive({ project: contribution, snapshots: [], hideDisconnected: false })
    expect(pictureOf(baked.scene)).toEqual(pictureOf(editor.scene))
    expect(pictureOf(baked.scene)).toEqual(pictureOf(drawNetworkScene(hinted)))
  })

  it('keeps one model: the graph, the scene and the record name the nodes the display shows', () => {
    const lonely: SourceNetwork = {
      network: { ...project.config, nodes: [...project.config.nodes, { id: 'spare' }] },
      observation: { nodes: { spare: { metadata: { note: 'unplugged' } } } },
    }
    const baked = derive({ project: lonely, snapshots: [], hideDisconnected: true })
    const ids = (list: { id: string }[]) => list.map((n) => n.id).sort()
    const shown = ['core', 'sw1', 'sw2', 'sw3']
    expect(ids(baked.model.config.nodes)).toEqual(shown)
    expect(ids(toNetworkGraph(baked.model).nodes)).toEqual(shown)
    expect(baked.scene.nodes.map((n) => n.node.id).sort()).toEqual(shown)
    expect(Object.keys(baked.observation.nodes ?? {})).not.toContain('spare')

    const all = derive({ project: lonely, snapshots: [], hideDisconnected: false })
    expect(ids(all.model.config.nodes)).toEqual([...shown, 'spare'].sort())
  })

  it('reports the stages in order', () => {
    const stages: string[] = []
    derive({ project: { network: project.config }, snapshots: [], hideDisconnected: false }, (s) =>
      stages.push(s),
    )
    expect(stages).toEqual(['resolve', 'layout'])
  })
})

describe('nameUnnamed', () => {
  it('shows a node nobody named by what its devices report, and never renames a named one', async () => {
    const { nameUnnamed } = await import('./derive.js')
    const model: NetworkModel = {
      config: {
        nodes: [
          { id: 'a', label: 'Core (hand)', sysName: 'core-1' },
          { id: 'b', sysName: 'edge-1' },
          { id: 'c', chassisId: '00:11:22:33:44:55' },
          { id: 'd', chassisId: '00:11:22:33:44:66' },
        ],
        links: [],
      },
    }
    const named = nameUnnamed(model, {
      nodes: { d: { metadata: { reportedName: 'cam-1' } } },
    })
    expect(named.config.nodes.map((n) => n.label)).toEqual([
      'Core (hand)',
      'edge-1',
      '00:11:22:33:44:55',
      'cam-1',
    ])
    expect(model.config.nodes[1]?.label).toBeUndefined()
  })
})
