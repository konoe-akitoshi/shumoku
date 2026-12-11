// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Every element of a bake is named by its registry entity before it is drawn (`derive`), so the
 * served graph's node and link ids are ULIDs, the scene shares them, they are stable across
 * re-bakes, and they round-trip through the metrics mapping.
 *
 * Run with: cd apps/server/api && pnpm exec vitest run test/db/entity-id-flip.test.ts
 */

import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { TopologyService } from '../../src/services/topology.ts'
import {
  attachSource,
  graphToSource,
  insertDataSource,
  type ObservedGraph as NetworkGraph,
  parsedGraph,
  setupTempDb,
  type TempDb,
} from './helper.ts'

// A ULID: 26 Crockford base32 chars (excludes I, L, O, U).
const ULID_RE = /^[0-9A-HJKMNP-TV-Z]{26}$/

/** A 2-node + 1-link graph with port identities so every element gets an entity. */
function sampleGraph(name: string): NetworkGraph {
  return {
    version: '1',
    name,
    nodes: [
      {
        id: 'a',
        label: 'A',
        identity: { mgmtIp: '10.0.0.1' },
        ports: [{ id: 'pa', label: 'Gi0/1', connectors: ['rj45'], identity: { ifName: 'Gi0/1' } }],
      },
      {
        id: 'b',
        label: 'B',
        identity: { mgmtIp: '10.0.0.2' },
        ports: [{ id: 'pb', label: 'Gi0/2', connectors: ['rj45'], identity: { ifName: 'Gi0/2' } }],
      },
    ],
    links: [{ id: 'L1', from: { node: 'a', port: 'pa' }, to: { node: 'b', port: 'pb' } }],
  } as NetworkGraph
}

describe('entity ids (via the derive worker)', () => {
  let db_: TempDb
  let svc: TopologyService
  beforeAll(() => {
    db_ = setupTempDb()
    svc = new TopologyService()
  })
  afterAll(() => db_.teardown())

  async function makeTopo(name: string): Promise<string> {
    const topo = await svc.create({ name })
    await svc.writeProjectOverlay(topo.id, graphToSource(sampleGraph(name)))
    attachSource(topo.id, insertDataSource('zabbix', `zbx_${name}`), 'metrics')
    return topo.id
  }

  test('resolved graph node/link ids are ULIDs (entity ids)', async () => {
    const topoId = await makeTopo('flip-int')
    const parsed = await svc.getParsed(topoId)
    expect(parsed).not.toBeNull()
    if (!parsed) return

    for (const node of parsedGraph(parsed).nodes) {
      // Both nodes have a network identity → each gets a ULID id === its entityId.
      expect(node.id).toMatch(ULID_RE)
      expect(node.id).toBe(node.entityId)
      // port.id stays the human-facing local name.
      expect(node.ports?.[0]?.id).not.toMatch(ULID_RE)
    }
    const link = parsedGraph(parsed).links[0]
    expect(link?.id).toMatch(ULID_RE)
    expect(link?.id).toBe(link?.entityId)
    // endpoints reference the flipped node ids
    expect(link?.from.node).toBe(
      parsedGraph(parsed).nodes.find((n) => n.entityId === link?.from.node)?.id,
    )
  })

  test('graph ↔ scene share the entity ids', async () => {
    const topoId = await makeTopo('flip-consistent')
    const parsed = await svc.getParsed(topoId)
    expect(parsed?.scene).toBeDefined()
    if (!parsed?.scene) return

    const graphNodeIds = new Set(parsed.graph.nodes.map((n) => n.id))
    for (const { node } of parsed.scene.nodes) {
      expect(graphNodeIds.has(node.id)).toBe(true)
    }
    // every wire is a graph link, and its endpoints are graph nodes
    const graphLinkIds = new Set(parsed.graph.links.map((l) => l.id))
    for (const { link } of parsed.scene.wires) {
      expect(link.id !== undefined && graphLinkIds.has(link.id)).toBe(true)
      expect(graphNodeIds.has(link.from.node)).toBe(true)
      expect(graphNodeIds.has(link.to.node)).toBe(true)
    }
    // scene ports sit on flipped (graph) nodes
    for (const port of parsed.scene.ports ?? []) {
      expect(graphNodeIds.has(port.nodeId)).toBe(true)
    }
  })

  test('ids are stable across a re-bake (resolve twice → same ids)', async () => {
    const topoId = await makeTopo('flip-stable')
    const first = await svc.getParsed(topoId)
    const firstNodeIds = first?.graph.nodes.map((n) => n.id).sort()
    const firstLinkId = first?.graph.links[0]?.id

    // Force a fresh derive (drops the artifact + bumps revision) and re-serve.
    await svc.rebake(topoId)
    const second = await svc.getParsed(topoId)
    const secondNodeIds = second?.graph.nodes.map((n) => n.id).sort()
    const secondLinkId = second?.graph.links[0]?.id

    expect(secondNodeIds).toEqual(firstNodeIds)
    expect(secondLinkId).toBe(firstLinkId)
  })

  test('the (entity-id) node/link ids round-trip through the metrics mapping', async () => {
    const topoId = await makeTopo('flip-mapping')
    const parsed = await svc.getParsed(topoId)
    const nodeId = parsed?.graph.nodes[0]?.id ?? ''
    const linkKey = parsed?.graph.links[0]?.id ?? ''
    expect(nodeId).toMatch(ULID_RE)
    expect(linkKey).toMatch(ULID_RE)

    await svc.updateMapping(topoId, {
      nodes: { [nodeId]: { hostId: '1' } },
      links: { [linkKey]: { monitoredNodeId: nodeId, interface: 'Gi0/1' } },
    })
    const m = (await svc.getParsed(topoId))?.mapping
    expect(m?.nodes?.[nodeId]?.hostId).toBe('1')
    expect(m?.links?.[linkKey]?.monitoredNodeId).toBe(nodeId)
  })
})
