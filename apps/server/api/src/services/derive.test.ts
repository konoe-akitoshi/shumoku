// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only

import { type NetworkModel, toNetworkGraph } from '@shumoku/core'
import { type DrawingScene, drawNetworkScene, layoutNetwork } from '@shumoku/renderer/static'
import { describe, expect, it } from 'vitest'
import type { SourceNetwork } from '../observation/types.js'
import { derive } from './derive.js'
import { shownModel } from './display-filter.js'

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
    const baked = derive({ project: contribution, snapshots: [] })
    expect(pictureOf(baked.scene)).toEqual(pictureOf(editor.scene))
    expect(pictureOf(baked.scene)).toEqual(pictureOf(drawNetworkScene(hinted)))
  })

  it('keeps the whole model; the picture leaves out what the display hides', () => {
    const lonely = (hide: boolean): SourceNetwork => ({
      network: { ...project.config, nodes: [...project.config.nodes, { id: 'spare' }] },
      observation: { nodes: { spare: { metadata: { note: 'unplugged' } } } },
      drawing: { settings: { hideDisconnected: hide } },
    })
    const ids = (list: { id: string }[]) => list.map((n) => n.id).sort()
    const linked = ['core', 'sw1', 'sw2', 'sw3']
    const all = [...linked, 'spare'].sort()

    const hidden = derive({ project: lonely(true), snapshots: [] })
    // the model and its record keep the spare, so the device list and a device read still see it
    expect(ids(hidden.model.config.nodes)).toEqual(all)
    expect(Object.keys(hidden.observation.nodes ?? {})).toContain('spare')
    // the scene and the graph the web UI reads leave it out, alike
    expect(hidden.scene.nodes.map((n) => n.node.id).sort()).toEqual(linked)
    expect(ids(toNetworkGraph(shownModel(hidden.model)).nodes)).toEqual(linked)

    const shown = derive({ project: lonely(false), snapshots: [] })
    expect(shown.scene.nodes.map((n) => n.node.id).sort()).toEqual(all)
    expect(shownModel(shown.model)).toBe(shown.model)
  })

  it('names a device by its entity when the project still writes a node at its old address', () => {
    // `core` was registered as E1 at 10.0.0.1; the device moved to 10.0.0.2 and is still E1
    const baked = derive({
      project: { network: { nodes: [{ id: 'core', address: '10.0.0.1' }], links: [] } },
      projectEntities: { nodes: { core: 'E1' }, ports: {} },
      snapshots: [
        {
          sourceId: 'scan',
          capturedAt: 1,
          status: 'ok',
          source: {
            network: {
              nodes: [{ id: 'dev', address: '10.0.0.2', chassisId: 'c1:00:00:00:00:01' }],
              links: [],
            },
          },
          entities: { nodes: { dev: 'E1' }, ports: {} },
        },
      ],
    })
    const byAddress = Object.fromEntries(baked.model.config.nodes.map((n) => [n.address, n.id]))
    expect(byAddress).toEqual({ '10.0.0.1': 'core', '10.0.0.2': 'E1' })
    expect(baked.entities.nodes).toEqual({ E1: 'E1' })
  })

  it('reports the stages in order', () => {
    const stages: string[] = []
    derive({ project: { network: project.config }, snapshots: [] }, (s) => stages.push(s))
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
