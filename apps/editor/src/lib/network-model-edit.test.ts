import {
  type NetworkGraph,
  type NetworkModel,
  readNetworkModel,
  toNetworkGraph,
} from '@shumoku/core'
import { describe, expect, it } from 'vitest'
import { applyGraphEdits } from './network-model-edit'

const yaml = `
name: Office
groups:
  - id: hq
    label: HQ
    groups:
      - id: rack
segments:
  - id: mgmt
    vlan: 10
    prefix: 10.0.10.0/24
    addresses:
      core: 10.0.10.1
routingDomains:
  - id: internet
redundancy:
  - id: pair
    nodes: [core, edge]
nodes:
  - id: core
    label: Core
    type: l3-switch
    product: Cisco/Catalyst/C9300
    software: IOS-XE 17.9
    asn: 65001
    group: rack
  - id: edge
    type: router
  - id: vm
    type: server
    host: edge
links:
  - id: l1
    endpoints: [{ node: core, port: ge-1 }, { node: edge, port: ge-0 }]
    speed: 2.5G
    segments: [mgmt]
    description: uplink
  - endpoints: [{ node: edge }, { routingDomain: internet }]
`

function edit(model: NetworkModel, change: (graph: NetworkGraph) => NetworkGraph): NetworkModel {
  const drawn = toNetworkGraph(model)
  return applyGraphEdits(model, drawn, change(structuredClone(drawn)))
}

describe('applyGraphEdits', () => {
  const model = readNetworkModel(yaml)

  it('keeps the model as it is when nothing is edited', () => {
    expect(edit(model, (g) => g)).toBe(model)
  })

  it('writes ports, plugs, cables and terminations into the configuration', () => {
    const next = edit(model, (g) => ({
      ...g,
      nodes: g.nodes.map((n) =>
        n.id === 'core'
          ? {
              ...n,
              productId: 'lib-1',
              ports: [{ id: 'ge-1', label: 'Gi1', connectors: ['sfp+'], speed: '10G' }],
            }
          : n,
      ),
      links: g.links.map((l) =>
        l.id === 'l1'
          ? {
              ...l,
              from: { ...l.from, plug: { cage: 'sfp+', module: { standard: '10GBASE-SR' } } },
              cable: { medium: 'fiber-mm', category: 'om4', productId: 'cab-1' },
              via: ['out-1'],
            }
          : l,
      ),
      terminations: [{ id: 'out-1', label: 'Outlet', role: 'outlet' }],
    }))
    const core = next.config.nodes.find((n) => n.id === 'core')
    expect(core?.productId).toBe('lib-1')
    expect(core?.ports).toEqual([
      { name: 'ge-1', label: 'Gi1', connectors: ['sfp+'], speed: '10G' },
    ])
    const link = next.config.links.find((l) => l.id === 'l1')
    expect(link?.endpoints[0]).toEqual({
      node: 'core',
      port: 'ge-1',
      plug: { cage: 'sfp+', module: { standard: '10GBASE-SR' } },
    })
    expect(link?.speed).toBe('10G')
    expect(link?.cable).toEqual({ type: 'om4', productId: 'cab-1' })
    expect(link?.via).toEqual(['out-1'])
    expect(next.config.terminations).toEqual([{ id: 'out-1', label: 'Outlet', role: 'outlet' }])
    expect(next.drawing).toBeUndefined()
  })

  it('keeps what the graph cannot say when a node is renamed', () => {
    const next = edit(model, (g) => ({
      ...g,
      nodes: g.nodes.map((n) => (n.id === 'core' ? { ...n, label: 'Core 1' } : n)),
    }))
    const core = next.config.nodes.find((n) => n.id === 'core')
    expect(core).toEqual({
      id: 'core',
      label: 'Core 1',
      type: 'l3-switch',
      product: 'Cisco/Catalyst/C9300',
      software: 'IOS-XE 17.9',
      asn: 65001,
      group: 'rack',
    })
    expect(next.config.routingDomains).toEqual(model.config.routingDomains)
    expect(next.config.links).toEqual(model.config.links)
  })

  it('adds a node and a link, and removes one with what refers to it', () => {
    const next = edit(model, (g) => ({
      ...g,
      nodes: [...g.nodes.filter((n) => n.id !== 'edge'), { id: 'ap', label: 'AP' }],
      links: [
        ...g.links.filter((l) => l.from.node !== 'edge' && l.to.node !== 'edge'),
        { id: 'l2', from: { node: 'core', port: 'ge-2' }, to: { node: 'ap', port: '' } },
      ],
    }))
    expect(next.config.nodes.map((n) => n.id)).toEqual(['core', 'vm', 'ap'])
    expect(next.config.nodes.find((n) => n.id === 'vm')?.host).toBeUndefined()
    expect(next.config.redundancy).toBeUndefined()
    expect(next.config.links).toEqual([
      // The routing domain's link is not drawn, so it stays.
      { endpoints: [{ node: 'edge' }, { routingDomain: 'internet' }] },
      { id: 'l2', endpoints: [{ node: 'core', port: 'ge-2' }, { node: 'ap' }] },
    ])
  })

  it('keeps a link as written until the field the graph draws from it is edited', () => {
    const plugged = edit(model, (g) => ({
      ...g,
      links: g.links.map((l) =>
        l.id === 'l1' ? { ...l, cable: { medium: 'fiber-mm' as const, length_m: 30 } } : l,
      ),
    }))
    const link = plugged.config.links.find((l) => l.id === 'l1')
    expect(link).toMatchObject({ speed: '2.5G', segments: ['mgmt'], description: 'uplink' })
    expect(link).toMatchObject({ cable: 'fiber-mm', length: '30m' })
  })

  it('moves a link between segments when its VLANs or end addresses change', () => {
    const next = edit(model, (g) => ({
      ...g,
      links: g.links.map((l) =>
        l.id === 'l1' ? { ...l, vlan: [10, 20], from: { ...l.from, ip: '10.0.10.2' } } : l,
      ),
    }))
    expect(next.config.links.find((l) => l.id === 'l1')?.segments).toEqual(['mgmt', 'vlan-20'])
    const mgmt = next.config.segments?.find((s) => s.id === 'mgmt')
    expect(mgmt).toMatchObject({ prefix: '10.0.10.0/24', addresses: { core: '10.0.10.2' } })
    expect(next.config.segments?.find((s) => s.id === 'vlan-20')).toEqual({
      id: 'vlan-20',
      vlan: 20,
    })
  })

  it('writes a redundancy kind to the set its ends form', () => {
    const next = edit(model, (g) => ({
      ...g,
      links: g.links.map((l) => (l.id === 'l1' ? { ...l, redundancy: 'mlag' as const } : l)),
    }))
    expect(next.config.redundancy).toEqual([{ id: 'pair', nodes: ['core', 'edge'], kind: 'mlag' }])
  })

  it('retains hosting when communication links are removed', () => {
    const next = edit(model, (g) => ({
      ...g,
      links: [],
    }))
    expect(next.config.nodes.find((n) => n.id === 'vm')).toEqual({
      id: 'vm',
      type: 'server',
      host: 'edge',
    })
  })

  it('moves a group to another parent', () => {
    const next = edit(model, (g) => ({
      ...g,
      subgraphs: g.subgraphs?.map(({ parent: _, ...sg }) => sg),
    }))
    expect(next.config.groups).toEqual([{ id: 'hq', label: 'HQ' }, { id: 'rack' }])
  })
})

describe('applyGraphEdits hosting', () => {
  const hostingModel = readNetworkModel(`
groups:
  - { id: rack }
  - { id: workloads }
redundancy:
  - { id: pool, label: Production, nodes: [host-a, host-b] }
nodes:
  - { id: host-a, label: Hypervisor A, type: server, group: rack }
  - { id: host-b, label: Hypervisor B, type: server, group: rack }
  - { id: vm, type: virtual-machine, host: host-a, group: workloads }
  - { id: pooled, type: vm, host: pool }
  - { id: service, host: host-a }
  - { id: unplaced, type: vm }
links:
  - { endpoints: [{ node: host-a }, { node: vm }], virtual: true }
`)

  it('preserves hosting when editing or removing a real portless host-to-VM link', () => {
    const graph = toNetworkGraph(hostingModel)
    const changed = applyGraphEdits(hostingModel, graph, {
      ...graph,
      links: graph.links.map((l) => ({ ...l, speedBps: 50e6 })),
    })
    expect(changed.config.links[0]?.speed).toBe('50M')
    expect(changed.config.nodes.find((n) => n.id === 'vm')?.host).toBe('host-a')
    const removed = applyGraphEdits(hostingModel, graph, { ...graph, links: [] })
    expect(removed.config.links).toEqual([])
    expect(removed.config.nodes.find((n) => n.id === 'vm')?.host).toBe('host-a')
  })

  it('preserves VM authoring types and hosting when renaming nodes', () => {
    const graph = toNetworkGraph(hostingModel)
    const changed = applyGraphEdits(hostingModel, graph, {
      ...graph,
      nodes: graph.nodes.map((n) => (n.id === 'vm' ? { ...n, label: 'Application' } : n)),
    })
    expect(changed.config.nodes.find((n) => n.id === 'vm')).toEqual({
      id: 'vm',
      label: 'Application',
      type: 'virtual-machine',
      host: 'host-a',
      group: 'workloads',
    })
    expect(hostingModel.config.nodes.find((n) => n.id === 'vm')?.label).toBeUndefined()
  })

  it('clears a removed host or dissolved pool without assigning its workloads elsewhere', () => {
    const graph = toNetworkGraph(hostingModel)
    const changed = applyGraphEdits(hostingModel, graph, {
      ...graph,
      nodes: graph.nodes.filter((n) => n.id !== 'host-a'),
      links: [],
    })
    expect(changed.config.redundancy).toBeUndefined()
    expect(changed.config.nodes.find((n) => n.id === 'vm')?.host).toBeUndefined()
    expect(changed.config.nodes.find((n) => n.id === 'pooled')?.host).toBeUndefined()
  })
})
