import { sourceToGraph } from '@shumoku/plugin-sdk'
import { describe, expect, it } from 'vitest'
import { deriveMapping } from '../observation/index.js'
import type { SourceNetwork } from '../observation/types.js'
import { bindSourceHosts, collapseOriginNetworks } from './source-topology.js'

const source: SourceNetwork = {
  network: {
    nodes: [{ id: 'guid', label: 'R', ports: [{ name: 'eth0', interfaceName: 'eth0' }] }],
    links: [],
  },
}
describe('source instance binding', () => {
  it('binds on every sync and includes newly discovered hosts without editing the overlay', () => {
    const next: SourceNetwork = {
      ...source,
      network: { ...source.network, nodes: [...source.network.nodes, { id: 'new', label: 'new' }] },
    }
    const result = bindSourceHosts(
      next,
      [
        { id: 'guid', name: 'R', status: 'unknown' },
        { id: 'new', name: 'new', status: 'unknown' },
      ],
      'instance-one',
    )
    const graph = sourceToGraph(result)
    const mappingOf = (sourceId: string) =>
      deriveMapping(graph, result.observation, new Set([sourceId]))
    expect(Object.keys(mappingOf('instance-one').nodes)).toEqual(['guid', 'new'])
    expect(mappingOf('instance-two').nodes).toEqual({})
    expect(result.observation?.nodes?.['guid']?.ports?.['eth0']?.attachments?.[0]).toMatchObject({
      sourceId: 'instance-one',
      interfaceName: 'eth0',
    })
    expect(source.observation).toBeUndefined()
  })
  it('does not bind names, ambiguous IDs or overwrite existing bindings', () => {
    const attachmentsOf = (s: SourceNetwork) => s.observation?.nodes?.['guid']?.attachments
    expect(
      attachmentsOf(
        bindSourceHosts(source, [{ id: 'different', name: 'R', status: 'unknown' }], 's'),
      ),
    ).toBeUndefined()
    const h = { id: 'guid', name: 'R', status: 'unknown' as const }
    expect(attachmentsOf(bindSourceHosts(source, [h, h], 's'))).toBeUndefined()
    const bound = bindSourceHosts(source, [h], 's')
    expect(bindSourceHosts(bound, [h], 's')).toEqual(bound)
  })
})

describe('collapseOriginNetworks', () => {
  it('merges same node id across origin-separated networks and preserves origin precedence', () => {
    const collapsed = collapseOriginNetworks([
      {
        origin: 'recorded',
        source: {
          network: {
            name: 'Zabbix',
            nodes: [{ id: 'h1', label: 'Core Router', address: '10.0.0.1', group: 'g1' }],
            links: [],
            groups: [{ id: 'g1', label: 'DC' }],
          },
          observation: {
            nodes: { h1: { vendorIds: { 'zabbix-hostid': '1' }, metadata: { hostname: 'core' } } },
          },
        },
      },
      {
        origin: 'selfReported',
        source: {
          network: {
            name: 'Zabbix',
            nodes: [
              { id: 'h1', sysName: 'core-rtr', type: 'router', ports: [{ name: 'et-0/0/0' }] },
            ],
            links: [],
          },
          observation: { nodes: { h1: { ports: { 'et-0/0/0': {} } } } },
        },
      },
      {
        origin: 'neighborReported',
        source: {
          network: {
            name: 'Zabbix',
            nodes: [
              { id: 'h1', ports: [{ name: 'et-0/0/0' }] },
              { id: 'ext1', label: 'peer', sysName: 'peer', ports: [{ name: 'eth1' }] },
            ],
            links: [
              {
                id: 'l1',
                endpoints: [
                  { node: 'h1', port: 'et-0/0/0' },
                  { node: 'ext1', port: 'eth1' },
                ],
              },
            ],
          },
        },
      },
    ])

    expect(collapsed.origin).toBe('selfReported')
    expect(collapsed.source.network.nodes).toHaveLength(2)
    const h1 = collapsed.source.network.nodes.find((n) => n.id === 'h1')
    expect(h1).toMatchObject({
      id: 'h1',
      label: 'Core Router',
      address: '10.0.0.1',
      sysName: 'core-rtr',
      type: 'router',
      group: 'g1',
    })
    expect(h1?.ports?.map((p) => p.name)).toEqual(['et-0/0/0'])
    expect(collapsed.source.network.links).toHaveLength(1)
    expect(collapsed.source.network.groups).toHaveLength(1)
    expect(collapsed.source.observation?.nodes?.['h1']?.vendorIds).toEqual({ 'zabbix-hostid': '1' })
  })
})
