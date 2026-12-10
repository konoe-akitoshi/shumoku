// Copyright (C) 2026 system_explorer contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { SystemExplorerPlugin } from './plugin.js'

const here = dirname(fileURLToPath(import.meta.url))

function makePlugin(config: Record<string, unknown> = {}): SystemExplorerPlugin {
  const plugin = new SystemExplorerPlugin()
  plugin.initialize(config)
  return plugin
}

describe('SystemExplorerPlugin', () => {
  it('has the expected identity and capabilities', () => {
    const plugin = makePlugin()
    expect(plugin.type).toBe('system-explorer')
    expect(plugin.displayName).toBe('System Explorer')
    expect(plugin.capabilities).toEqual(['topology', 'scenario'])
  })

  it('reports the bundled data set in testConnection', async () => {
    const result = await makePlugin().testConnection()
    expect(result.success).toBe(true)
    expect(result.message).toMatch(/6 samples, 7 scenarios \(bundled snapshot\)/)
  })

  it('lists the public samples only (no internal/operational data)', async () => {
    const plugin = makePlugin()
    expect((await plugin.listTopologies()).sort()).toEqual([
      'bgp',
      'ipsec',
      'kerberos',
      'lvs-dns',
      'ra',
      'tailscale',
    ])
  })

  it('fetchTopology returns the authored SourceNetwork for the configured sample', async () => {
    const plugin = makePlugin({ sample: 'lvs-dns' })
    const source = await plugin.fetchTopology()
    expect(source.network.name).toBe('LVS/DSR DNS クラスタ')
    expect(source.network.nodes.length).toBeGreaterThan(0)
    expect(source.network.links.length).toBeGreaterThan(0)
    // Every node must reference a link endpoint, and links must reference nodes.
    const nodeIds = new Set(source.network.nodes.map((n) => n.id))
    for (const link of source.network.links) {
      for (const end of link.endpoints) {
        if (end.node) expect(nodeIds.has(end.node)).toBe(true)
      }
    }
  })

  it('defaults to the first bundled sample when none is configured', async () => {
    const first = (await makePlugin().listTopologies())[0]
    const viaDefault = await makePlugin().fetchTopology()
    const viaExplicit = await makePlugin({ sample: first }).fetchTopology()
    expect(viaDefault.network).toEqual(viaExplicit.network)
  })

  it('throws on an unknown sample', async () => {
    const plugin = makePlugin({ sample: 'does-not-exist' })
    await expect(plugin.fetchTopology()).rejects.toThrow(/unknown sample/)
  })

  it('lists scenarios keyed by their unique id and stamps the owning topology', async () => {
    const plugin = makePlugin()
    const list = await plugin.listScenarios()
    expect(list.length).toBe(7)
    const ids = list.map((s) => s.id)
    expect(new Set(ids).size).toBe(ids.length) // ids are unique
    expect(ids).toContain('lvs-keepalived')
    const kee = list.find((s) => s.id === 'lvs-keepalived')
    if (!kee) throw new Error('lvs-keepalived scenario is missing from the bundled data')
    expect(kee.topology).toBe('lvs-dns') // two scenarios share one topology
    expect(kee.stepCount).toBeGreaterThan(0)
  })

  it('getScenario returns a parsed document with steps and events', async () => {
    const plugin = makePlugin()
    const doc = await plugin.getScenario('lvs-dns')
    expect(doc.id).toBe('lvs-dns')
    expect(doc.topology).toBe('lvs-dns')
    expect(Array.isArray(doc.steps)).toBe(true)
    expect(doc.steps.length).toBeGreaterThan(0)
    const evts = doc.steps.flatMap((s) => s.events)
    expect(evts.length).toBeGreaterThan(0)
    const kinds = new Set(evts.map((e) => e.kind))
    expect(kinds.has('pkt')).toBe(true)
    expect(kinds.has('local')).toBe(true)
  })

  it('getScenario throws on an unknown id', async () => {
    await expect(makePlugin().getScenario('nope')).rejects.toThrow(/unknown scenario/)
  })

  it('exposes a JSON Schema with the documented required fields', () => {
    const schema = makePlugin().scenarioSchema()
    expect(schema['$id']).toBe('https://shumoku.dev/schemas/system-explorer-scenario.json')
    expect(schema['required']).toEqual(['id', 'name', 'steps'])
    expect(schema['$defs']).toBeTruthy()
  })

  it('dispatches the scenario.* / topology.* nativeApi methods', async () => {
    const plugin = makePlugin()
    const viaNative = (await plugin.nativeApi('scenario.list', {})) as unknown
    expect(viaNative).toEqual(await plugin.listScenarios())
    const doc = (await plugin.nativeApi('scenario.get', { id: 'ra' })) as { id: string }
    expect(doc.id).toBe('ra')
    const schema = (await plugin.nativeApi('scenario.schema', {})) as Record<string, unknown>
    expect(schema['$id']).toBeTruthy()
    const topologies = (await plugin.nativeApi('topology.list', {})) as string[]
    expect(topologies).toEqual(await plugin.listTopologies())
    await expect(plugin.nativeApi('no.such.method', {})).rejects.toThrow(/unknown nativeApi method/)
  })
})

describe('SystemExplorerPlugin with dataUrl (remote published data)', () => {
  const realFetch = globalThis.fetch
  afterEach(() => {
    globalThis.fetch = realFetch
  })

  /** Mock fetch serving the hop-common-manual `explorer/data/` layout from the real bundled files. */
  function mockDataUrlFetch(): void {
    const dataDir = join(here, '..', 'data')
    const topologyRa = readFileSync(join(dataDir, 'topology-ra.yaml'), 'utf8')
    const scenarioRa = readFileSync(join(dataDir, 'scenario-ra-slaac.yml'), 'utf8')
    const manifest = {
      source: { name: 'system_explorer', repo: 'test', sha: 'test' },
      samples: [
        {
          id: 'ra',
          name: 'IPv6 RA / SLAAC',
          scenarios: [
            { id: 'ra', name: 'RA', file: 'ra/scenario/slaac.yml', steps: 5, topology: 'ra' },
          ],
        },
      ],
    }
    const base = 'http://example.test/hop-common-manual/explorer/data'
    const files: Record<string, { body: string; json?: boolean }> = {
      [`${base}/manifest.json`]: { body: JSON.stringify(manifest), json: true },
      [`${base}/ra/topology.yaml`]: { body: topologyRa },
      [`${base}/ra/scenario/slaac.yml`]: { body: scenarioRa },
    }
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input)
      const entry = files[url]
      if (!entry) return new Response('not found', { status: 404 })
      return new Response(entry.body, {
        status: 200,
        headers: { 'Content-Type': entry.json ? 'application/json' : 'text/plain' },
      })
    }) as typeof fetch
  }

  it('loads manifest + topology + scenario from the published layout', async () => {
    mockDataUrlFetch()
    const plugin = makePlugin({ dataUrl: 'http://example.test/hop-common-manual/explorer/data/' })
    const conn = await plugin.testConnection()
    expect(conn.message).toMatch(
      /1 samples, 1 scenarios \(remote http:\/\/example\.test\/hop-common-manual\/explorer\/data\)/,
    )
    const list = await plugin.listScenarios()
    expect(list).toHaveLength(1)
    expect(list[0].id).toBe('ra')
    expect(list[0].topology).toBe('ra')
    const doc = await plugin.getScenario('ra')
    expect(doc.steps.length).toBeGreaterThan(0)
    const topo = await plugin.fetchTopology()
    expect(topo.network.nodes.length).toBeGreaterThan(0)
  })

  it('reuses the bundled data for identical content', async () => {
    mockDataUrlFetch()
    const remote = makePlugin({ dataUrl: 'http://example.test/hop-common-manual/explorer/data' })
    const bundled = makePlugin({ sample: 'ra' })
    expect((await remote.fetchTopology()).network).toEqual((await bundled.fetchTopology()).network)
    const remoteDoc = await remote.getScenario('ra')
    const bundledDoc = await bundled.getScenario('ra')
    expect(remoteDoc).toEqual(bundledDoc)
  })

  it('rejects with a clear error when the data URL is unreachable', async () => {
    globalThis.fetch = (async () => new Response('boom', { status: 500 })) as typeof fetch
    const plugin = makePlugin({ dataUrl: 'http://example.test/explorer/data' })
    await expect(plugin.listScenarios()).rejects.toThrow(/dataUrl fetch failed: HTTP 500/)
  })
})
