import { rateFromBps } from '@shumoku/core'
import { sourceToGraph, validateTopologyIdentityContract } from '@shumoku/plugin-sdk'
import { describe, expect, it } from 'vitest'
import { convertZabbixToGraph as convert, convertZabbixToOriginNetworks } from './topology.js'
import type { ZabbixHost, ZabbixLldpNeighbor } from './types.js'

const OPTS = { sourceId: 'inst1', observedAt: 1_700_000_000_000 }
const NO_NBR = new Map<string, ZabbixLldpNeighbor[]>()
const NO_DESCR = new Map<string, string>()

function mkHost(over: Partial<ZabbixHost> & { hostid: string; name: string }): ZabbixHost {
  return { host: '0.0.0.0', status: '0', ...over }
}

describe('convertZabbixToGraph', () => {
  it('builds host nodes: label=host.name, address, hostname metadata, host-group parent', () => {
    const hosts = [
      mkHost({
        hostid: '1',
        host: '172.16.0.2', // host.host is the IP — must NOT be used as sysName
        name: 'ptxA.noc',
        interfaces: [{ ip: '172.16.0.2', main: '1', type: '2', useip: '1' }],
        hostgroups: [{ groupid: '98', name: '016.000.seg' }],
      }),
    ]
    const src = convert(hosts, NO_NBR, NO_DESCR, OPTS)
    const node = src.network.nodes[0]
    const observed = src.observation?.nodes?.[node?.id ?? '']
    const g = sourceToGraph(src)
    const n = g.nodes[0]
    expect(n?.label).toBe('ptxA.noc')
    // The device's attributes are on the configuration node ...
    expect(node?.sysName).toBeUndefined()
    expect(node?.address).toBe('172.16.0.2')
    // ... and Zabbix's own id in its observation.
    expect(observed?.vendorIds).toEqual({ 'zabbix-hostid': '1' })
    expect(observed?.metadata?.['hostname']).toBe('ptxA.noc')
    // Host-group names land on the node too (for topology ScopeFilter matching).
    expect(observed?.metadata?.['hostGroups']).toEqual(['016.000.seg'])
    expect(n?.parent).toBe('inst1:sg:016.000.seg')
    expect(g.subgraphs?.[0]?.label).toBe('016.000.seg')
  })

  it('derives device type/vendor/model from SNMP sysDescr when inventory is empty', () => {
    const hosts = [mkHost({ hostid: '1', name: 'ptxA.noc' })]
    const descr = new Map([
      ['1', 'Juniper Networks, Inc. ptx10002-60mr internet router, JUNOS 26.2'],
    ])
    const src = convert(hosts, NO_NBR, descr, OPTS)
    const g = sourceToGraph(src)
    expect(g.nodes[0]?.spec).toMatchObject({ kind: 'hardware', vendor: 'juniper', type: 'router' })
    expect(g.nodes[0]?.spec?.model).toContain('ptx10002')
  })

  it('prefers structured inventory.{vendor,model,type} over parsing', () => {
    const hosts = [
      mkHost({
        hostid: '1',
        name: 'x',
        inventory: { vendor: 'Cisco', model: 'C9300', type: 'switch' },
      }),
    ]
    const src = convert(hosts, NO_NBR, NO_DESCR, OPTS)
    const g = sourceToGraph(src)
    expect(g.nodes[0]?.spec).toMatchObject({ vendor: 'cisco', model: 'C9300', type: 'l2-switch' })
  })

  it('honors Zabbix "/" nested host groups as nested subgraphs', () => {
    const hosts = [
      mkHost({ hostid: '1', name: 'x', hostgroups: [{ groupid: '5', name: 'DC/Rack1/Top' }] }),
    ]
    const src = convert(hosts, NO_NBR, NO_DESCR, OPTS)
    const g = sourceToGraph(src)
    expect(g.nodes[0]?.parent).toBe('inst1:sg:DC/Rack1/Top')
    const byId = new Map((g.subgraphs ?? []).map((s) => [s.id, s]))
    expect(byId.get('inst1:sg:DC')?.label).toBe('DC')
    expect(byId.get('inst1:sg:DC')?.parent).toBeUndefined()
    expect(byId.get('inst1:sg:DC/Rack1')?.parent).toBe('inst1:sg:DC')
    expect(byId.get('inst1:sg:DC/Rack1/Top')?.parent).toBe('inst1:sg:DC/Rack1')
    expect(byId.get('inst1:sg:DC/Rack1/Top')?.label).toBe('Top')
  })

  it('picks the most-specific group; a catch-all (largest) loses', () => {
    const mk = (id: string, extra: boolean) =>
      mkHost({
        hostid: id,
        name: `h${id}`,
        hostgroups: [
          { groupid: '9', name: 'all' },
          ...(extra ? [{ groupid: '1', name: 'seg' }] : []),
        ],
      })
    const src = convert([mk('1', true), mk('2', false), mk('3', false)], NO_NBR, NO_DESCR, OPTS)
    const g = sourceToGraph(src)
    expect(g.nodes.find((n) => n.id === 'inst1:host:1')?.parent).toBe('inst1:sg:seg')
    expect(g.nodes.find((n) => n.id === 'inst1:host:2')?.parent).toBe('inst1:sg:all')
  })

  it('builds LLDP links with real ports + bandwidth, de-duping the mirror', () => {
    const hosts = [mkHost({ hostid: '1', name: 'A' }), mkHost({ hostid: '2', name: 'B' })]
    const nbr = new Map<string, ZabbixLldpNeighbor[]>([
      [
        '1',
        [
          {
            localIf: 'et-0/0/1',
            remSysname: 'B',
            remPortId: 'et-0/0/9',
            speedBps: 100_000_000_000,
          },
        ],
      ],
      [
        '2',
        [
          {
            localIf: 'et-0/0/9',
            remSysname: 'A',
            remPortId: 'et-0/0/1',
            speedBps: 100_000_000_000,
          },
        ],
      ],
    ])
    const src = convert(hosts, nbr, NO_DESCR, OPTS)
    const g = sourceToGraph(src)
    expect(g.links).toHaveLength(1)
    expect(src.network.links[0]?.speed).toBe(rateFromBps(100_000_000_000))
    expect(src.network.links[0]?.speed).toBe('100G')
    expect(src.observation?.links?.['inst1:link:0']?.provenance?.source).toBe('inst1')
    const localPort = g.nodes
      .find((n) => n.id === 'inst1:host:1')
      ?.ports?.find((p) => p.label === 'et-0/0/1')
    // The local ifName is the authoritative port name: the configuration port,
    // the observation entry and the link end all write it, so link metric
    // bindings resolve across re-scans (the #363 contract). Both hosts name
    // their own ports from their local LLDP side.
    expect(localPort?.speed).toBe('100g')
    const portNames = (id: string) =>
      src.network.nodes.find((n) => n.id === id)?.ports?.map((p) => p.name)
    expect(portNames('inst1:host:1')).toEqual(['et-0/0/1'])
    expect(portNames('inst1:host:2')).toEqual(['et-0/0/9'])
    expect(src.observation?.nodes?.['inst1:host:1']?.ports?.['et-0/0/1']?.provenance?.source).toBe(
      'inst1',
    )
    expect(src.observation?.nodes?.['inst1:host:2']?.ports?.['et-0/0/9']).toBeDefined()
    const link = src.network.links[0]
    expect(link?.endpoints.map((e) => ('node' in e ? `${e.node}|${e.port}` : '')).sort()).toEqual([
      'inst1:host:1|et-0/0/1',
      'inst1:host:2|et-0/0/9',
    ])
  })

  it('adds a PARENT-tag link where LLDP saw no neighbor', () => {
    const hosts = [
      mkHost({ hostid: '1', name: 'child.life', tags: [{ tag: 'PARENT', value: 'up.noc' }] }),
      mkHost({ hostid: '2', name: 'up.noc' }),
    ]
    const src = convert(hosts, NO_NBR, NO_DESCR, OPTS)
    const g = sourceToGraph(src)
    expect(g.links).toHaveLength(1)
    expect(src.network.links[0]?.speed).toBeUndefined()
    expect([g.links[0]?.from.node, g.links[0]?.to.node].sort()).toEqual([
      'inst1:host:1',
      'inst1:host:2',
    ])
  })

  it('does not duplicate an LLDP link with a PARENT-tag link', () => {
    const hosts = [
      mkHost({ hostid: '1', name: 'A', tags: [{ tag: 'PARENT', value: 'B' }] }),
      mkHost({ hostid: '2', name: 'B' }),
    ]
    const nbr = new Map<string, ZabbixLldpNeighbor[]>([
      ['1', [{ localIf: 'e1', remSysname: 'B', remPortId: 'e2' }]],
    ])
    const src = convert(hosts, nbr, NO_DESCR, OPTS)
    const g = sourceToGraph(src)
    expect(g.links).toHaveLength(1)
    expect(g.links[0]?.from.port).toBe('e1')
  })

  it('synthesizes external nodes, or drops them when includeExternalNeighbors=false', () => {
    const hosts = [mkHost({ hostid: '1', name: 'A' })]
    const nbr = new Map<string, ZabbixLldpNeighbor[]>([
      ['1', [{ localIf: 'e1', remSysname: 'ext.x', remPortId: 'p' }]],
    ])
    const src = convert(hosts, nbr, NO_DESCR, OPTS)
    const g = sourceToGraph(src)
    expect(g.nodes.find((n) => n.id === 'inst1:ext:ext.x')).toBeDefined()
    expect(src.observation?.nodes?.['inst1:ext:ext.x']?.metadata?.['external']).toBe(true)
    // The TLV's system name is the neighbor's own, so it is the node's sysName.
    expect(src.network.nodes.find((n) => n.id === 'inst1:ext:ext.x')?.sysName).toBe('ext.x')
    const g2 = sourceToGraph(
      convert(hosts, nbr, NO_DESCR, { ...OPTS, includeExternalNeighbors: false }),
    )
    expect(g2.nodes).toHaveLength(1)
    expect(g2.links).toHaveLength(0)
  })

  it("emits no subgraphs/parents with groupBy:'none'", () => {
    const hosts = [mkHost({ hostid: '1', name: 'A', hostgroups: [{ groupid: '1', name: 'g' }] })]
    const src = convert(hosts, NO_NBR, NO_DESCR, { ...OPTS, groupBy: 'none' })
    const g = sourceToGraph(src)
    expect(g.subgraphs).toBeUndefined()
    expect(g.nodes[0]?.parent).toBeUndefined()
  })

  // Identity contract guard (plugin-contract invariant, #569)
  it('satisfies the topology identity contract: nodes have identity keys, linked ports have names', () => {
    const hosts = [mkHost({ hostid: '1', name: 'A' }), mkHost({ hostid: '2', name: 'B' })]
    const nbr = new Map<string, ZabbixLldpNeighbor[]>([
      [
        '1',
        [
          {
            localIf: 'et-0/0/1',
            remSysname: 'B',
            remPortId: 'et-0/0/9',
            speedBps: 10_000_000_000,
          },
        ],
      ],
    ])
    const src = convert(hosts, nbr, NO_DESCR, OPTS)
    const { nodesMissingIdentity, portsMissingName } = validateTopologyIdentityContract(src)
    expect(nodesMissingIdentity).toEqual([])
    expect(portsMissingName).toEqual([])
  })

  it('identity contract: hosts with no interfaces still have an identity key (zabbix hostid)', () => {
    const hosts = [mkHost({ hostid: '99', name: 'standalone.noc' })]
    const src = convert(hosts, NO_NBR, NO_DESCR, OPTS)
    const { nodesMissingIdentity } = validateTopologyIdentityContract(src)
    expect(nodesMissingIdentity).toEqual([])
  })

  it('uses inventory.name as sysName when present; label stays as display name', () => {
    const hosts = [
      mkHost({
        hostid: '1',
        host: '10.0.0.1',
        name: 'acc-main-1f-01 - Access Switch',
        inventory: { name: 'acc-main-1f-01' },
      }),
    ]
    const src = convert(hosts, NO_NBR, NO_DESCR, OPTS)
    const n = src.network.nodes[0]
    expect(n?.label).toBe('acc-main-1f-01 - Access Switch')
    expect(n?.sysName).toBe('acc-main-1f-01')
  })

  it('leaves sysName unset when inventory.name is absent: host.name is only the label', () => {
    const hosts = [
      mkHost({
        hostid: '1',
        host: '10.0.0.1',
        name: 'ptxA.noc',
        inventory: { vendor: 'Juniper' }, // no inventory.name
      }),
    ]
    const src = convert(hosts, NO_NBR, NO_DESCR, OPTS)
    const n = src.network.nodes[0]
    expect(n?.label).toBe('ptxA.noc')
    expect(n?.sysName).toBeUndefined()
    // ... yet the node is still recognizable by Zabbix's own id.
    expect(src.observation?.nodes?.[n?.id ?? '']?.vendorIds?.['zabbix-hostid']).toBe('1')
  })

  it('resolves LLDP neighbor by real sysname (inventory.name); no stub created', () => {
    const hosts = [
      mkHost({
        hostid: '1',
        host: '10.0.0.1',
        name: 'acc-main-1f-01 - Access Switch',
        inventory: { name: 'acc-main-1f-01' },
      }),
      mkHost({
        hostid: '2',
        host: '10.0.0.2',
        name: 'core-sw - Core Switch',
        inventory: { name: 'core-sw' },
      }),
    ]
    // core-sw's LLDP TLV reports 'acc-main-1f-01' (the real sysname, not the display name)
    const nbr = new Map<string, ZabbixLldpNeighbor[]>([
      ['2', [{ localIf: 'gi1', remSysname: 'acc-main-1f-01', remPortId: 'gi2' }]],
    ])
    const src = convert(hosts, nbr, NO_DESCR, OPTS)
    const g = sourceToGraph(src)
    // Only the two host nodes should exist — no stub for 'acc-main-1f-01'
    expect(g.nodes).toHaveLength(2)
    expect(g.links).toHaveLength(1)
    const nodeIds = new Set(g.nodes.map((n) => n.id))
    expect(nodeIds.has('inst1:host:1')).toBe(true)
    expect(nodeIds.has('inst1:host:2')).toBe(true)
    // Link endpoints must point to the two host nodes
    const link = g.links[0]
    expect([link?.from.node, link?.to.node].sort()).toEqual(['inst1:host:1', 'inst1:host:2'])
  })

  it('resolves LLDP neighbor by host.name as fallback when no inventory.name', () => {
    const hosts = [
      mkHost({ hostid: '1', name: 'ptxA.noc' }),
      mkHost({ hostid: '2', name: 'ptxB.noc' }),
    ]
    const nbr = new Map<string, ZabbixLldpNeighbor[]>([
      ['2', [{ localIf: 'et-0/0/1', remSysname: 'ptxA.noc', remPortId: 'et-0/0/1' }]],
    ])
    const src = convert(hosts, nbr, NO_DESCR, OPTS)
    const g = sourceToGraph(src)
    expect(g.nodes).toHaveLength(2)
    expect(g.links).toHaveLength(1)
    const link = g.links[0]
    expect([link?.from.node, link?.to.node].sort()).toEqual(['inst1:host:1', 'inst1:host:2'])
  })
})

describe('convertZabbixToOriginNetworks', () => {
  it('separates recorded host inventory, selfReported SNMP/sysName/ports, and neighborReported LLDP', () => {
    const hosts = [
      mkHost({
        hostid: '1',
        host: '172.16.0.2',
        name: 'ptxA.noc',
        interfaces: [{ ip: '172.16.0.2', main: '1', type: '2', useip: '1' }],
        inventory: { name: 'ptx-a-sys' },
        hostgroups: [{ groupid: '98', name: 'DC/Core' }],
      }),
      mkHost({
        hostid: '2',
        host: '172.16.0.3',
        name: 'leaf1.noc',
        interfaces: [{ ip: '172.16.0.3', main: '1', type: '2', useip: '1' }],
        tags: [{ tag: 'PARENT', value: 'upstream-gw' }],
      }),
    ]
    const nbr = new Map<string, ZabbixLldpNeighbor[]>([
      [
        '1',
        [
          {
            localIf: 'et-0/0/0',
            remSysname: 'ext-core',
            remChassisId: 'aa:bb:cc:dd:ee:ff',
            remPortId: 'Ethernet1',
            speedBps: 100_000_000_000,
          },
        ],
      ],
    ])
    const descr = new Map([
      ['1', 'Juniper Networks, Inc. ptx10002-60mr internet router, JUNOS 26.2'],
    ])

    const networks = convertZabbixToOriginNetworks(hosts, nbr, descr, OPTS)
    expect(networks.map((n) => n.origin)).toEqual(['recorded', 'selfReported', 'neighborReported'])

    const recorded = networks.find((n) => n.origin === 'recorded')?.source
    const selfReported = networks.find((n) => n.origin === 'selfReported')?.source
    const neighborReported = networks.find((n) => n.origin === 'neighborReported')?.source
    if (!recorded || !selfReported || !neighborReported) throw new Error('expected all 3 origins')

    // Recorded holds hosts, host groups, and PARENT-tag fallback links
    expect(recorded.network.nodes.some((n) => n.id === 'inst1:host:1')).toBe(true)
    expect(recorded.network.groups).toHaveLength(1)
    expect(recorded.network.links).toHaveLength(1)
    expect(recorded.network.links[0]?.id).toContain(':link:parent:')

    // Self-reported holds sysName, SNMP sysDescr-derived type/product, and local ports under same node id
    const selfNode = selfReported.network.nodes.find((n) => n.id === 'inst1:host:1')
    expect(selfNode?.sysName).toBe('ptx-a-sys')
    expect(selfNode?.type).toBe('router')
    expect(selfNode?.ports?.map((p) => p.name)).toEqual(['et-0/0/0'])

    // Neighbor-reported holds LLDP links and external LLDP peers
    expect(neighborReported.network.links).toHaveLength(1)
    expect(neighborReported.network.nodes.some((n) => n.id === 'inst1:ext:ext-core')).toBe(true)

    // Every origin network satisfies the identity contract on its own
    for (const entry of networks) {
      expect(validateTopologyIdentityContract(entry.source)).toEqual({
        nodesMissingIdentity: [],
        portsMissingName: [],
      })
    }
  })
})
