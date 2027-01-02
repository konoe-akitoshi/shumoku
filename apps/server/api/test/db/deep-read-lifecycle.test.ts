// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * A device's reading lives only as long as the device can be read: excluding it, taking its
 * credential away or unlinking the credential from the topology takes the reading out.
 *
 * Run with: cd apps/server/api && pnpm exec vitest run test/db/deep-read-lifecycle.test.ts
 */

import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { getDatabase, timestamp } from '../../src/db/index.ts'
import type { SourceNetwork } from '../../src/observation/types.ts'
import type { DeviceReadSnapshot, DeviceReadTarget } from '../../src/plugins/device-read.ts'
import { pluginRegistry } from '../../src/plugins/registry.ts'
import { registerSnmpPlugin, SNMP_TYPE, SnmpPlugin } from '../../src/plugins/snmp-plugin.ts'
import { DataSourceService } from '../../src/services/datasource.ts'
import {
  clearReadings,
  deviceReadSourceIds,
  ensureDeviceReadSources,
  forgetReadStatus,
  keepReadable,
  readableOf,
  readDevicesInto,
  withdrawUnreadable,
} from '../../src/services/deep-read-service.ts'
import { ObservationsService } from '../../src/services/observations.ts'
import { TopologySourcesService } from '../../src/services/topology-sources.ts'
import type { ParsedTopology } from '../../src/services/topology.ts'
import { attachSource, insertDataSource, setupTempDb } from './helper.ts'

/** The SNMP source as migration 043 leaves the built-in one: its id kept, its type `snmp`. */
const SNMP_SOURCE = 'deep-read'

const A = 'deep-read:node:10.0.0.1'
const B = 'deep-read:node:10.0.0.2'
const PEER = 'deep-read:node:lldp:aa:aa:aa:aa:aa:aa'

/** Two switches read over SNMP, each with an LLDP neighbour: A sees the peer, B sees A. */
const reading: SourceNetwork = {
  network: {
    nodes: [
      { id: A, address: '10.0.0.1', chassisId: '00:00:00:00:00:0a' },
      { id: B, address: '10.0.0.2', chassisId: '00:00:00:00:00:0b' },
      { id: PEER, chassisId: 'aa:aa:aa:aa:aa:aa' },
    ],
    links: [
      { id: 'a-peer', endpoints: [{ node: A, port: 'e1' }, { node: PEER }] },
      {
        id: 'b-a',
        endpoints: [
          { node: B, port: 'e1' },
          { node: A, port: 'e2' },
        ],
      },
    ],
  },
  observation: {
    nodes: {
      [A]: { metadata: { readVia: 'snmp' } },
      [B]: { metadata: { readVia: 'snmp' } },
      [PEER]: { metadata: { syncState: 'notice' } },
    },
    links: {},
  },
}

describe('deep-read readings follow device access', () => {
  let teardown: () => void
  let observations: ObservationsService

  beforeAll(() => {
    teardown = setupTempDb().teardown
    observations = new ObservationsService()
    if (!pluginRegistry.has(SNMP_TYPE)) registerSnmpPlugin(pluginRegistry)
  })
  afterAll(() => teardown())

  /** A topology holding the reading, with one linked credential reading both switches. */
  async function topology(tag: string) {
    const db = getDatabase()
    const id = `topo-${tag}`
    const now = timestamp()
    db.query('INSERT INTO topologies (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)').run(
      id,
      id,
      now,
      now,
    )
    if (!db.query('SELECT 1 FROM data_sources WHERE id = ?').get(SNMP_SOURCE)) {
      insertDataSource(SNMP_TYPE, SNMP_SOURCE)
    }
    attachSource(id, SNMP_SOURCE, 'topology')
    await observations.record({
      topologyId: id,
      sourceId: SNMP_SOURCE,
      capturedAt: Date.now(),
      status: 'ok',
      source: reading,
    })
    const credential = `cred-${tag}`
    db.query(
      `INSERT INTO credential
         (id, name, method, params_json, secret_json, secret_changed_at, created_at, updated_at)
       VALUES (?, ?, 'snmp', '{}', '{"community":"test-community"}', 0, 0, 0)`,
    ).run(credential, credential)
    db.query(
      'INSERT INTO topology_credential (topology_id, credential_id, added_at) VALUES (?, ?, 0)',
    ).run(id, credential)
    const entityOf = (local: string) =>
      (
        db
          .query<{ entity_id: string }, [string, string, string]>(
            `SELECT entity_id FROM entity_element
              WHERE topology_id = ? AND source_id = ? AND kind = 'node' AND local_id = ?`,
          )
          .get(id, SNMP_SOURCE, local) ?? { entity_id: '' }
      ).entity_id
    for (const local of [A, B]) {
      db.query(
        `INSERT INTO device_access (entity_id, topology_id, credential_id, enabled, last_status, updated_at)
         VALUES (?, ?, ?, 1, 'ok', 0)`,
      ).run(entityOf(local), id, credential)
    }
    const nodes = () =>
      (observations.getContribution(id, SNMP_SOURCE)?.network.nodes ?? []).map((n) => n.id)
    const links = () =>
      (observations.getContribution(id, SNMP_SOURCE)?.network.links ?? []).map((l) => l.id)
    return { id, credential, entityOf, nodes, links }
  }

  test('keeps every reading while the devices can be read', async () => {
    const t = await topology('readable')
    expect(await withdrawUnreadable(t.id, observations)).toBe(false)
    expect(t.nodes().sort()).toEqual([A, B, PEER].sort())
  })

  test('an excluded device takes out its reading, its links and the neighbour only it saw', async () => {
    const t = await topology('excluded')
    getDatabase()
      .query('UPDATE device_access SET enabled = 0 WHERE entity_id = ?')
      .run(t.entityOf(A))
    expect(await withdrawUnreadable(t.id, observations)).toBe(true)
    expect(t.nodes()).toEqual([B])
    expect(t.links()).toEqual([])
  })

  test('a row left on an entity merged away does not keep the device readable', async () => {
    const t = await topology('merged')
    const db = getDatabase()
    // an inventory's entity for A, merged into A's, still holds an enabled row with the credential
    db.query(
      `INSERT INTO entity_registry (id, topology_id, kind, parent_id, status, first_seen_at, last_seen_at)
       VALUES ('absorbed-merged', ?, 'node', NULL, 'active', 0, 0)`,
    ).run(t.id)
    db.query("INSERT INTO entity_alias (old_id, new_id) VALUES ('absorbed-merged', ?)").run(
      t.entityOf(A),
    )
    db.query(
      `INSERT INTO device_access (entity_id, topology_id, credential_id, enabled, updated_at)
       VALUES ('absorbed-merged', ?, ?, 1, 0)`,
    ).run(t.id, t.credential)
    db.query('UPDATE device_access SET enabled = 0 WHERE entity_id = ?').run(t.entityOf(A))
    expect(await withdrawUnreadable(t.id, observations)).toBe(true)
    expect(t.nodes()).toEqual([B])
  })

  test('a device turned off while it was being read stays out when the read lands', async () => {
    const t = await topology('racing')
    const a = t.entityOf(A)
    getDatabase().query('UPDATE device_access SET enabled = 0 WHERE entity_id = ?').run(a)
    expect(await withdrawUnreadable(t.id, observations)).toBe(true)
    // the read that was running brings A back; the registry no longer knows its node
    const landed = keepReadable(reading, readableOf(t.id, SNMP_SOURCE, new Map([[A, a]])))
    expect(landed.network.nodes.map((n) => n.id)).toEqual([B])
  })

  test('a device that only failed to answer keeps its reading', async () => {
    const t = await topology('lost')
    getDatabase()
      .query("UPDATE device_access SET last_status = 'failed' WHERE entity_id = ?")
      .run(t.entityOf(A))
    expect(await withdrawUnreadable(t.id, observations)).toBe(false)
    expect(t.nodes().sort()).toEqual([A, B, PEER].sort())
  })

  test('unlinking the credential from the topology takes every reading out', async () => {
    const t = await topology('unlinked')
    getDatabase()
      .query('DELETE FROM topology_credential WHERE topology_id = ? AND credential_id = ?')
      .run(t.id, t.credential)
    expect(await withdrawUnreadable(t.id, observations)).toBe(true)
    expect(t.nodes()).toEqual([])
  })

  test('deleting the credential takes every reading out', async () => {
    const t = await topology('deleted')
    getDatabase().query('DELETE FROM credential WHERE id = ?').run(t.credential)
    expect(await withdrawUnreadable(t.id, observations)).toBe(true)
    expect(t.nodes()).toEqual([])
  })

  test('clearing takes the readings out and keeps the credentials', async () => {
    const t = await topology('cleared')
    expect(clearReadings(t.id, observations)).toBeGreaterThan(0)
    expect(t.nodes()).toEqual([])
    const rows = getDatabase()
      .query<{ credential_id: string; last_status: string | null }, [string]>(
        'SELECT credential_id, last_status FROM device_access WHERE topology_id = ?',
      )
      .all(t.id)
    expect(rows).toHaveLength(2)
    expect(rows.every((r) => r.credential_id === t.credential && r.last_status === null)).toBe(true)
  })

  /** The merged topology as the read sees it: the two switches by their entities and addresses. */
  const parsedOf = (t: { entityOf: (local: string) => string }) =>
    ({
      model: {
        config: {
          nodes: [
            { id: t.entityOf(A), address: '10.0.0.1' },
            { id: t.entityOf(B), address: '10.0.0.2' },
          ],
          links: [],
        },
      },
    }) as unknown as ParsedTopology

  /** An SNMP source that answers with `answer` and remembers what it was asked to read. */
  const fakeReader = (answer: DeviceReadSnapshot) => {
    const asked: DeviceReadTarget[][] = []
    const plugin = new SnmpPlugin()
    plugin.readDevices = async (targets) => {
      asked.push([...targets])
      return answer
    }
    return { plugin, asked }
  }

  test('a read replaces what it read again, keeps a device that failed, drops a neighbour no longer named', async () => {
    const t = await topology('reread')
    // A answers and its LLDP names B but no longer the peer; B does not answer
    const { plugin, asked } = fakeReader({
      status: 'partial',
      capturedAt: 1,
      source: {
        network: {
          nodes: [{ id: A, address: '10.0.0.1', chassisId: '00:00:00:00:00:0a' }],
          links: [
            {
              id: 'b-a',
              endpoints: [
                { node: B, port: 'e1' },
                { node: A, port: 'e2' },
              ],
            },
          ],
        },
        observation: { nodes: { [A]: { metadata: { readVia: 'snmp' } } } },
      },
      targets: [
        { address: '10.0.0.1', status: 'ok' },
        { address: '10.0.0.2', status: 'failed', error: 'timed out' },
      ],
    })
    const read = await readDevicesInto(t.id, SNMP_SOURCE, plugin, parsedOf(t), observations)
    // both devices were asked for, each with the community its credential holds
    expect(asked[0]?.map((x) => [x.address, x.community])).toEqual([
      ['10.0.0.1', 'test-community'],
      ['10.0.0.2', 'test-community'],
    ])
    expect(read.source.network.nodes.map((n) => n.id).sort()).toEqual([A, B].sort())
    // B, not read again, keeps its reading; A's line to the peer is gone, and the peer with it
    expect(read.source.network.links.map((l) => l.id)).toEqual(['b-a'])
    // how each read went is on the devices' access rows
    const status = (local: string) =>
      (
        getDatabase()
          .query<{ last_status: string }, [string]>(
            'SELECT last_status FROM device_access WHERE entity_id = ?',
          )
          .get(t.entityOf(local)) ?? { last_status: '' }
      ).last_status
    expect([status(A), status(B)]).toEqual(['ok', 'failed'])
  })

  test('a device that may no longer be read is not asked for, and its reading goes', async () => {
    const t = await topology('reread-excluded')
    getDatabase()
      .query('UPDATE device_access SET enabled = 0 WHERE entity_id = ?')
      .run(t.entityOf(B))
    const { plugin, asked } = fakeReader({
      status: 'ok',
      capturedAt: 1,
      source: {
        network: { nodes: [{ id: A, address: '10.0.0.1' }], links: [] },
        observation: { nodes: { [A]: { metadata: { readVia: 'snmp' } } } },
      },
      targets: [{ address: '10.0.0.1', status: 'ok' }],
    })
    const read = await readDevicesInto(t.id, SNMP_SOURCE, plugin, parsedOf(t), observations)
    expect(asked[0]?.map((x) => x.address)).toEqual(['10.0.0.1'])
    expect(read.source.network.nodes.map((n) => n.id)).toEqual([A])
  })

  test('the first read attaches the SNMP source, first in the order; a later one reuses it', async () => {
    const db = getDatabase()
    const fresh = (id: string) =>
      db
        .query('INSERT INTO topologies (id, name, created_at, updated_at) VALUES (?, ?, 0, 0)')
        .run(id, id)
    fresh('topo-first-read')
    fresh('topo-second-read')
    const dataSources = new DataSourceService()
    const topologySources = new TopologySourcesService()
    // the built-in source, as migration 043 leaves it, already exists from the other tests
    const first = await ensureDeviceReadSources('topo-first-read', dataSources, topologySources)
    expect(first).toEqual([SNMP_SOURCE])
    expect(deviceReadSourceIds('topo-first-read')).toEqual([SNMP_SOURCE])
    const row = db
      .query<{ priority: number }, [string]>(
        'SELECT priority FROM topology_data_sources WHERE topology_id = ?',
      )
      .get('topo-first-read')
    expect(row?.priority).toBe(100)
    expect(await ensureDeviceReadSources('topo-second-read', dataSources, topologySources)).toEqual(
      [SNMP_SOURCE],
    )
    expect(dataSources.list().filter((ds) => ds.type === SNMP_TYPE)).toHaveLength(1)
  })

  test('a read that ran alongside another folds in what the other recorded, and is recorded after it', async () => {
    const t = await topology('overlap')
    const { plugin } = fakeReader({
      status: 'ok',
      capturedAt: 1,
      source: {
        network: { nodes: [{ id: A, address: '10.0.0.1', mac: 'aa:00:00:00:00:01' }], links: [] },
        observation: { nodes: { [A]: { metadata: { readVia: 'snmp' } } } },
      },
      targets: [{ address: '10.0.0.1', status: 'partial' }],
    })
    // while A is being read, a read of B alone lands (the Devices screen during a sync)
    const read = plugin.readDevices.bind(plugin)
    plugin.readDevices = async (targets) => {
      const prior = observations.getContribution(t.id, SNMP_SOURCE) ?? reading
      await observations.record({
        topologyId: t.id,
        sourceId: SNMP_SOURCE,
        capturedAt: Date.now(),
        status: 'ok',
        source: {
          ...prior,
          network: {
            ...prior.network,
            nodes: prior.network.nodes.map((n) => (n.id === B ? { ...n, sysName: 'sw-b' } : n)),
          },
        },
      })
      return read(targets.filter((x) => x.address === '10.0.0.1'))
    }
    const started = Date.now()
    const result = await readDevicesInto(t.id, SNMP_SOURCE, plugin, parsedOf(t), observations)
    expect(result.source.network.nodes.find((n) => n.id === B)?.sysName).toBe('sw-b')
    expect(result.capturedAt).toBeGreaterThanOrEqual(started)
    const recorded = await observations.record({
      topologyId: t.id,
      sourceId: SNMP_SOURCE,
      capturedAt: result.capturedAt,
      status: result.status,
      source: result.source,
    })
    expect(recorded.contributionChanged).toBe(true)
  })

  test('a read no device answered is a failed read: it says so and replaces nothing', async () => {
    const t = await topology('nobody-home')
    const { plugin } = fakeReader({
      status: 'partial',
      capturedAt: 1,
      source: { network: { nodes: [], links: [] } },
      warnings: ['SNMP read 10.0.0.1: timed out'],
      targets: [
        { address: '10.0.0.1', status: 'failed', error: 'timed out' },
        { address: '10.0.0.2', status: 'failed', error: 'timed out' },
      ],
    })
    const read = await readDevicesInto(t.id, SNMP_SOURCE, plugin, parsedOf(t), observations)
    expect(read.status).toBe('failed')
    expect(read.statusMessage).toBe('None of the 2 devices answered')
    expect(read.warnings).toEqual(['SNMP read 10.0.0.1: timed out'])
    await observations.record({
      topologyId: t.id,
      sourceId: SNMP_SOURCE,
      capturedAt: read.capturedAt,
      status: read.status,
      source: read.source,
    })
    expect(t.nodes().sort()).toEqual([A, B, PEER].sort())
  })

  test('forgetting the read status sends the devices back to waiting for their first read', async () => {
    const t = await topology('forgotten')
    forgetReadStatus(t.id)
    const rows = getDatabase()
      .query<{ credential_id: string | null; last_status: string | null }, [string]>(
        'SELECT credential_id, last_status FROM device_access WHERE topology_id = ?',
      )
      .all(t.id)
    expect(rows.map((r) => r.last_status)).toEqual([null, null])
    expect(rows.every((r) => r.credential_id === t.credential)).toBe(true)
  })
})
