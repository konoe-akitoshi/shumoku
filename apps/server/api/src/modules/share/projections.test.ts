import type { Link, NetworkGraph, Node, Subgraph } from '@shumoku/core'
import type { MetricsData } from '@shumoku/plugin-sdk'
import type { DrawingScene } from '@shumoku/renderer/static'
import { describe, expect, it } from 'vitest'
import { createShareApplicationService } from '../../app/share.js'
import type { DashboardService } from '../../services/dashboard.js'
import type { DataSourceService } from '../../services/datasource.js'
import type { ParsedTopology, TopologyService } from '../../services/topology.js'
import type { Topology } from '../../types.js'
import {
  publicDashboardLayout,
  publicGraph,
  publicScene,
  publicTopologyContext,
  publicTopologyGraph,
} from './projections.js'

describe('public dashboard layout', () => {
  it('keeps how a widget shows what it reads, and drops every other key', () => {
    const layout = {
      columns: 12,
      rowHeight: 100,
      margin: 8,
      secret: 'dropped',
      widgets: [
        {
          id: 'w1',
          type: 'alerts',
          position: { x: 0, y: 0, w: 4, h: 4 },
          config: {
            dataSourceId: 'ds1',
            title: 'Alerts',
            maxItems: 5,
            autoRefresh: 10,
            showResolved: true,
            staleAfterHours: 12,
            query: 'internal',
          },
        },
        {
          id: 'w2',
          type: 'device-status',
          position: { x: 4, y: 0, w: 4, h: 3 },
          config: { topologyId: 't1', showDetail: true },
        },
      ],
    }
    expect(JSON.parse(publicDashboardLayout(JSON.stringify(layout)))).toEqual({
      columns: 12,
      rowHeight: 100,
      margin: 8,
      widgets: [
        {
          id: 'w1',
          type: 'alerts',
          position: { x: 0, y: 0, w: 4, h: 4 },
          config: {
            dataSourceId: 'ds1',
            title: 'Alerts',
            maxItems: 5,
            autoRefresh: 10,
            showResolved: true,
            staleAfterHours: 12,
          },
        },
        {
          id: 'w2',
          type: 'device-status',
          position: { x: 4, y: 0, w: 4, h: 3 },
          config: { topologyId: 't1', showDetail: true },
        },
      ],
    })
  })

  it('shows nothing for a layout it cannot read', () => {
    expect(publicDashboardLayout('not json')).toBe('{"widgets":[]}')
  })
})

// Fictional data-source id. The drawn graph no longer carries provenance, but a graph an older
// artifact hands in may: it must not appear anywhere in a share response.
const SECRET = 'ds-secret-source-0042'
const provenance = { source: SECRET, state: 'confirmed', observedAt: 1 }

const node = (id: string) =>
  ({
    id,
    label: id,
    provenance,
    ports: [{ id: `${id}-p1`, label: 'p1', provenance }],
  }) as unknown as Node
const link = {
  id: 'l1',
  from: { node: 'a', port: 'a-p1' },
  to: { node: 'b', port: 'b-p1' },
  provenance,
} as unknown as Link
const subgraph = { id: 'sg1', label: 'Zone', provenance } as unknown as Subgraph

const graph = {
  name: 'Example',
  nodes: [node('a'), node('b')],
  links: [link],
  subgraphs: [subgraph],
} as unknown as NetworkGraph
const box = { x: 0, y: 0, width: 10, height: 10 }
const scene = {
  nodes: graph.nodes.map((n) => ({ node: n, box })),
  groups: [{ group: subgraph, box }],
  wires: [{ link, points: [], radii: [], stroke: 1, label: { x: 0, y: 0 } }],
  inner: [{ link, host: 'a' }],
  bounds: box,
} as unknown as DrawingScene
const metrics: MetricsData = { nodes: {}, links: {}, timestamp: 1 }
const parsed = { id: 't1', name: 'Example', graph, scene, metrics } as unknown as ParsedTopology
const topology = { id: 't1', name: 'Example' } as Topology

describe('share projections', () => {
  it('drop provenance from the graph and scene, inner links and context subgraphs included', () => {
    const outputs = [
      publicGraph(graph),
      publicScene(scene),
      publicTopologyGraph(parsed),
      publicTopologyContext(parsed),
    ]
    for (const output of outputs) expect(JSON.stringify(output)).not.toContain(SECRET)
  })

  it('keep what the shared viewer draws', () => {
    const out = publicGraph(graph)
    expect(out.nodes.map((n) => n.id)).toEqual(['a', 'b'])
    expect(out.nodes[0]?.ports?.[0]?.id).toBe('a-p1')
    expect(out.links[0]?.from.node).toBe('a')
    expect(out.subgraphs?.[0]?.label).toBe('Zone')
    expect(publicScene(scene).inner?.[0]?.host).toBe('a')
  })
})

describe('share routes', () => {
  const service = createShareApplicationService({
    topologies: {
      getByShareToken: () => topology,
      get: () => topology,
      getParsed: async () => parsed,
    } as unknown as TopologyService,
    dashboards: {
      getByShareToken: () => ({
        id: 'd1',
        name: 'D',
        layoutJson: JSON.stringify({ widgets: [{ config: { topologyId: 't1' } }] }),
      }),
    } as unknown as DashboardService,
    dataSources: {} as unknown as DataSourceService,
  })

  it('never include a data-source id in any topology response', async () => {
    const results = [
      await service.topology('tok', 'context'),
      await service.topology('tok', 'graph'),
      await service.topology('tok', 'view'),
      await service.topology('tok', 'render'),
      await service.dashboardTopology('tok', 't1', 'graph'),
      await service.dashboardTopology('tok', 't1', 'context'),
      await service.dashboardTopology('tok', 't1', 'metadata'),
    ]
    for (const result of results) {
      expect(result.ok).toBe(true)
      expect(JSON.stringify(result)).not.toContain(SECRET)
    }
  })
})
