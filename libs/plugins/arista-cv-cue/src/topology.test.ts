import { sourceToGraph } from '@shumoku/core'
import { validateTopologyIdentityContract } from '@shumoku/plugin-sdk'
import { describe, expect, it } from 'vitest'
import { buildTopology, primaryUplink } from './topology.js'
import type { CvManagedDevice, CvSwitch } from './types.js'

const AP: CvManagedDevice = {
  boxId: 4,
  name: 'j58-2f-pub-ap-02',
  macaddress: '30:86:2D:83:BE:BF',
  model: 'C-250',
  vendorName: 'Arista',
  ipAddress: '192.168.11.53',
  active: true,
  uplinkWiredInterfacesInfo: {
    sensorLanPortName: 'LAN1',
    sensorLinkSpeed: 10000,
    lan1Data: {
      name: 'eth0',
      primaryInterface: true,
      linkStatus: 1,
      linkSpeed: 10000,
      switchName: 'j58-test-AP-PoESW-01',
      switchPortId: 'Ethernet13',
      switchChassisId: 'e0:fa:5b:71:ff:75',
      switchVendor: 'AristaNe',
    },
  },
}

const SWITCH: CvSwitch = {
  name: 'j58-test-AP-PoESW-01',
  vendor: 'AristaNe',
  chassisId: 'e0:fa:5b:71:ff:75',
  numAps: 48,
}

describe('primaryUplink', () => {
  it('prefers the primary LAN port over stale LLDP data on an earlier port', () => {
    const uplink = primaryUplink({
      uplinkWiredInterfacesInfo: {
        lan1Data: {
          name: 'eth0',
          primaryInterface: false,
          switchName: 'localhost',
          switchChassisId: 'e0:fa:5b:71:ff:75',
        },
        lan2Data: {
          name: 'eth1',
          primaryInterface: true,
          switchName: 'j58-1f-ten-sw-02',
          switchPortId: 'Ethernet13',
          switchChassisId: '2c:dd:e9:f6:af:89',
        },
      },
    })

    expect(uplink).toMatchObject({
      name: 'eth1',
      primaryInterface: true,
      switchName: 'j58-1f-ten-sw-02',
      switchPortId: 'Ethernet13',
    })
  })
})

describe('buildTopology', () => {
  it('emits AP + switch nodes and the AP↔switch link', () => {
    const src = buildTopology([AP], [SWITCH])
    const g = sourceToGraph(src)
    expect(g.nodes).toHaveLength(2)
    const ap = g.nodes.find((n) => n.spec?.type === 'access-point')
    const sw = g.nodes.find((n) => n.spec?.type === 'l2-switch')
    const sourceAp = src.network.nodes.find((n) => n.id === ap?.id)
    const sourceSw = src.network.nodes.find((n) => n.id === sw?.id)
    // CV-CUE reports `30:86:2D:83:BE:BF`; MAC-shaped attributes are canonicalised
    // to lowercase so the same AP seen by a source that spells MACs differently
    // still matches. See `normalizeMacKey`.
    expect(sourceAp).toMatchObject({ address: '192.168.11.53', mac: '30:86:2d:83:be:bf' })
    // The operator-set AP name is the label, never the device's own sysName.
    expect(sourceAp?.sysName).toBeUndefined()
    expect(src.observation?.nodes?.[ap?.id ?? '']?.vendorIds).toEqual({ 'cvcue-boxid': '4' })
    expect(ap?.spec).toMatchObject({ vendor: 'arista', model: 'c-250' })
    expect(sourceSw).toMatchObject({
      chassisId: 'e0:fa:5b:71:ff:75',
      mac: 'e0:fa:5b:71:ff:75',
      sysName: 'j58-test-AP-PoESW-01',
    })
    expect(src.observation?.nodes?.[sw?.id ?? '']?.vendorIds).toEqual({
      'cvcue-switch-chassis': 'e0:fa:5b:71:ff:75',
    })
    expect(g.links).toHaveLength(1)
    const link = g.links[0]
    expect(link?.from.node).toBe(ap?.id)
    expect(link?.from.port).toBe('eth0')
    expect(link?.to.node).toBe(sw?.id)
    expect(link?.to.port).toBe('Ethernet13')
    expect(link?.speedBps).toBe(10_000 * 1_000_000)
    expect(src.network.links[0]?.speed).toBe('10G')
  })

  it('does not duplicate a switch seeded by /switches and referenced by an uplink', () => {
    const g = sourceToGraph(buildTopology([AP], [SWITCH]))
    const switches = g.nodes.filter((n) => n.spec?.type === 'l2-switch')
    expect(switches).toHaveLength(1)
  })

  it('satisfies the topology identity contract', () => {
    const result = validateTopologyIdentityContract(buildTopology([AP], [SWITCH]))
    expect(result.nodesMissingIdentity).toEqual([])
    expect(result.portsMissingName).toEqual([])
  })

  it('still emits an inactive AP that reports a real switch (link kept)', () => {
    // A dormant AP whose last-known uplink is a real switch keeps its edge; its
    // down/stale state is a poll-time concern (uplinkToLinkMetrics).
    const stale = { ...AP, active: false }
    const g = sourceToGraph(buildTopology([stale], [SWITCH]))
    expect(g.nodes.filter((n) => n.spec?.type === 'access-point')).toHaveLength(1)
    expect(g.links).toHaveLength(1)
  })

  it('drops the phantom "localhost" uplink but keeps the AP node', () => {
    // Pre-recabling APs report switchName:"localhost" — a switch that does not
    // exist. We must not draw that cable (wrong + unroutable), but the AP still
    // renders (it rejoins the fabric once it comes online and reports a real
    // switch).
    const phantom: CvManagedDevice = {
      ...AP,
      active: false,
      uplinkWiredInterfacesInfo: {
        lan1Data: {
          name: 'eth0',
          linkStatus: 1,
          switchName: 'localhost',
          switchChassisId: '00:00:00:00:00:00',
        },
      },
    }
    const g = sourceToGraph(buildTopology([phantom], []))
    expect(g.nodes.filter((n) => n.spec?.type === 'access-point')).toHaveLength(1)
    expect(g.links).toHaveLength(0)
  })

  it('groups APs into nested location subgraphs (switches stay unparented)', () => {
    const ap = { ...AP, locationId: { type: 'locallocationid', id: 57 } }
    const locations = {
      id: 0,
      name: 'root',
      children: [{ id: 32, name: 'kenbun', children: [{ id: 57, name: '1F' }] }],
    }
    const src = buildTopology([ap], [SWITCH], locations)
    const g = sourceToGraph(src)
    const apNode = g.nodes.find((n) => n.spec?.type === 'access-point')
    const swNode = g.nodes.find((n) => n.spec?.type === 'l2-switch')
    // AP parented into its floor; switch left unparented so it merges by its attributes.
    expect(apNode?.parent).toBe('cvcue-loc:57')
    expect(swNode?.parent).toBeUndefined()
    // The floor subgraph is nested under the building; both carry region identity
    // in the observation record (a drawing carries none).
    const floor = g.subgraphs?.find((s) => s.id === 'cvcue-loc:57')
    const building = g.subgraphs?.find((s) => s.id === 'cvcue-loc:32')
    expect(floor).toMatchObject({ label: '1F', parent: 'cvcue-loc:32' })
    expect(building).toMatchObject({ label: 'kenbun' })
    expect(building?.parent).toBeUndefined()
    expect(src.observation?.groups).toEqual({
      'cvcue-loc:57': { identity: { name: '1F' } },
      'cvcue-loc:32': { identity: { name: 'kenbun' } },
    })
  })
})
