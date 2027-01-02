import type { Alert, AlertQueryOptions } from '@shumoku/plugin-sdk'
import {
  publicAlert,
  publicDashboardLayout,
  publicScene,
  publicTopology,
  publicTopologyContext,
  publicTopologyGraph,
} from '../modules/share/projections.js'
import type { DashboardService } from '../services/dashboard.js'
import type { DataSourceService } from '../services/datasource.js'
import { getLatestMetrics, liveSubscriberCount, subscribeMetrics } from '../services/metrics-hub.js'
import type { ParsedTopology, TopologyService } from '../services/topology.js'
import type { ShareApplicationService, ShareReadResult } from './services.js'
import { applyMappingBandwidthToScene } from './topology-graph.js'
import { buildRenderOutput } from './topology-queries.js'

interface ReachableSet {
  topologyIds: Set<string>
  dataSourceIds: Set<string>
}

function referencedIds(layoutJson: string): ReachableSet {
  const topologyIds = new Set<string>()
  const dataSourceIds = new Set<string>()
  try {
    const layout = JSON.parse(layoutJson) as { widgets?: { config?: Record<string, unknown> }[] }
    for (const widget of layout.widgets ?? []) {
      const topologyId = widget.config?.['topologyId']
      if (typeof topologyId === 'string') topologyIds.add(topologyId)
      const dataSourceId = widget.config?.['dataSourceId']
      if (typeof dataSourceId === 'string') dataSourceIds.add(dataSourceId)
    }
  } catch {
    // A malformed layout grants access to nothing.
  }
  return { topologyIds, dataSourceIds }
}

function failure(status: 400 | 404 | 422 | 500, error: string): ShareReadResult<never> {
  return { ok: false, status, error }
}

async function parsedOrError(topologies: TopologyService, id: string) {
  const parsed = await topologies.getParsed(id)
  if (parsed) return { ok: true as const, parsed }
  if (topologies.getParseError(id)) {
    return { ok: false as const, result: failure(422, 'Topology is currently unavailable') }
  }
  return { ok: false as const, result: failure(500, 'Failed to parse topology') }
}

/**
 * A shared diagram as a viewer draws it: the graph and the scene the Server baked, through the
 * public strip. A shared topology and a topology on a shared dashboard are served the same, so
 * neither viewer lays the network out again in the browser.
 */
function publicView(parsed: ParsedTopology) {
  return {
    ...publicTopologyGraph(parsed),
    scene: publicScene(applyMappingBandwidthToScene(parsed.scene, parsed.mapping)),
    stale: parsed.stale ?? false,
  }
}

export function createShareApplicationService(dependencies: {
  topologies: TopologyService
  dashboards: DashboardService
  dataSources: DataSourceService
  /** The Server's alert collection: a shared dashboard reads what it found, never the plugin. */
  alerts: { read(sourceId: string, options: AlertQueryOptions): Promise<Alert[]> }
}): ShareApplicationService {
  const { topologies, dashboards, dataSources, alerts } = dependencies
  const dashboardGrant = (token: string): ReachableSet | null => {
    const dashboard = dashboards.getByShareToken(token)
    return dashboard ? referencedIds(dashboard.layoutJson) : null
  }
  return {
    async topology(token, resource) {
      const topology = topologies.getByShareToken(token)
      if (!topology) return failure(404, 'Not found')
      try {
        const resolved = await parsedOrError(topologies, topology.id)
        if (!resolved.ok) return resolved.result
        if (resource === 'context') {
          return { ok: true, value: publicTopologyContext(resolved.parsed) }
        }
        if (resource === 'render') {
          return { ok: true, value: await buildRenderOutput(resolved.parsed) }
        }
        return { ok: true, value: publicView(resolved.parsed) }
      } catch (error) {
        return failure(500, error instanceof Error ? error.message : String(error))
      }
    },
    dashboard(token) {
      const dashboard = dashboards.getByShareToken(token)
      return dashboard
        ? {
            ok: true,
            value: {
              id: dashboard.id,
              name: dashboard.name,
              layoutJson: publicDashboardLayout(dashboard.layoutJson),
            },
          }
        : failure(404, 'Not found')
    },
    async dashboardTopology(token, id, resource) {
      const grant = dashboardGrant(token)
      if (!grant?.topologyIds.has(id)) return failure(404, 'Not found')
      const topology = topologies.get(id)
      if (!topology) return failure(404, 'Not found')
      try {
        const resolved = await parsedOrError(topologies, id)
        if (!resolved.ok) return resolved.result
        if (resource === 'metadata') {
          return { ok: true, value: publicTopology(topology, resolved.parsed.mapping) }
        }
        if (resource === 'view') return { ok: true, value: publicView(resolved.parsed) }
        return { ok: true, value: publicTopologyContext(resolved.parsed) }
      } catch (error) {
        return failure(500, error instanceof Error ? error.message : String(error))
      }
    },
    async dashboardAlerts(token, id, options) {
      const grant = dashboardGrant(token)
      if (!grant?.dataSourceIds.has(id)) return failure(404, 'Not found')
      if (!(await dataSources.hasAlertsCapability(id))) {
        return failure(400, 'Data source does not support alerts')
      }
      try {
        return { ok: true, value: (await alerts.read(id, options)).map(publicAlert) }
      } catch (error) {
        // The upstream's own words (an address, a status) stay in the Server's log; a public
        // viewer learns only that the alerts could not be read.
        console.error('[share] alerts from data source failed:', error)
        return failure(500, 'Alerts are unavailable')
      }
    },
    topologyStreamId: (token) => topologies.getByShareToken(token)?.id ?? null,
    dashboardTopologyStreamId(token, id) {
      return dashboardGrant(token)?.topologyIds.has(id) ? id : null
    },
    liveSubscriberCount,
    latestMetrics: (id) => getLatestMetrics(id) ?? null,
    subscribeMetrics,
    servedRevision: (id) => topologies.servedRevisionOf(id),
    mappingVersion: (id) => topologies.mappingVersionOf(id),
  }
}
