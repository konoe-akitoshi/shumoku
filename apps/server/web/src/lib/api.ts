/**
 * API Client
 * Handles all communication with the Shumoku server API
 */

import type { NetworkGraph, SourceNetwork } from '@shumoku/core'
import type { Scene } from '@shumoku/renderer'
import createClient from 'openapi-fetch'
import type { components, paths } from './api.generated'
import type {
  Alert,
  AlertQueryOptions,
  CompositionMode,
  ConnectionResult,
  Dashboard,
  DashboardInput,
  DataSource,
  DataSourceInput,
  MetricsMapping,
  ResolvedRecordView,
  ScopeFilter,
  ScopeMode,
  SourceMetricsMapping,
  SyncJob,
  SyncMode,
  SystemInfo,
  Topology,
  TopologyContext,
  TopologyDataSource,
  TopologyDataSourceInput,
  TopologyInput,
} from './types'

const BASE_URL = '/api'
const contractClient = createClient<paths>({ baseUrl: BASE_URL })
type ApiSourceNetwork = components['schemas']['SourceNetwork']

/** The token-scoped SSE stream of a shared topology's live metrics. */
export function sharedTopologyStreamUrl(token: string): string {
  return `/api/share/topologies/${token}/metrics/stream`
}

/** The token-scoped SSE stream of a topology's live metrics on a shared dashboard. */
export function sharedDashboardStreamUrl(token: string, topologyId: string): string {
  return `/api/share/dashboards/${token}/topologies/${topologyId}/metrics/stream`
}

/**
 * Read a topology view (`/view`): the graph and the scene the Server baked. Raw `fetch`, as the
 * payload carries tagged maps the typed client does not describe. 202 means the first bake is
 * still running.
 */
async function fetchView(path: string): Promise<TopologyViewResponse> {
  const response = await fetch(`${BASE_URL}${path}`)
  if (response.status === 202) return { deriving: true }
  if (!response.ok) {
    let message = `HTTP error ${response.status}`
    try {
      const data = (await response.json()) as { error?: string }
      if (data.error) message = data.error
    } catch {
      // Ignore JSON parsing error
    }
    throw new ApiError(message, response.status)
  }
  return (await response.json()) as TopologyViewResponse
}

function alertQuery(options?: AlertQueryOptions) {
  return {
    timeRange: options?.timeRange,
    activeOnly: options?.activeOnly === undefined ? undefined : String(options.activeOnly),
    minSeverity: options?.minSeverity,
  }
}

class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

function contractError(error: unknown, response: Response): never {
  let message = `HTTP error ${response.status}`
  if (typeof error === 'object' && error !== null) {
    if ('error' in error && typeof error.error === 'string') message = error.error
    else if ('message' in error && typeof error.message === 'string') message = error.message
  }
  throw new ApiError(message, response.status)
}

import type { DataSourcePluginInfo } from './types'

/** The graph and the server-baked drawing of a topology, as `/view` serves them. */
interface TopologyViewResponse {
  id?: string
  name?: string
  graph?: NetworkGraph
  /** The record beside the graph (absent on a shared view). */
  record?: ResolvedRecordView
  scene?: Scene
  stale?: boolean
  deriving?: boolean
}

// Data Sources API
export const dataSources = {
  list: async (): Promise<DataSource[]> => {
    const { data, error, response } = await contractClient.GET('/datasources')
    if (!data) return contractError(error, response)
    return data
  },

  listByCapability: async (
    capability: 'topology' | 'metrics' | 'alerts',
  ): Promise<DataSource[]> => {
    const { data, error, response } = await contractClient.GET(
      '/datasources/by-capability/{capability}',
      { params: { path: { capability } } },
    )
    if (!data) return contractError(error, response)
    return data
  },

  getPluginTypes: async (): Promise<DataSourcePluginInfo[]> => {
    const { data, error, response } = await contractClient.GET('/datasources/types')
    if (!data) return contractError(error, response)
    return data
  },

  /** Dynamic candidates for an `optionsSource` schema field (connection-backed). */
  getConfigOptions: async (id: string, key: string) => {
    const { data, error, response } = await contractClient.GET(
      '/datasources/{id}/config-options/{key}',
      { params: { path: { id, key } } },
    )
    if (!data) return contractError(error, response)
    return data
  },

  /** Derived, display-only connection info (e.g. webhook URL). Generic across plugins. */
  getConnectionInfo: async (id: string, origin: string) => {
    const { data, error, response } = await contractClient.GET(
      '/datasources/{id}/connection-info',
      { params: { path: { id }, query: { origin } } },
    )
    if (!data) return contractError(error, response)
    return data
  },

  get: async (id: string): Promise<DataSource> => {
    const { data, error, response } = await contractClient.GET('/datasources/{id}', {
      params: { path: { id } },
    })
    if (!data) return contractError(error, response)
    return data
  },

  create: async (input: DataSourceInput): Promise<DataSource> => {
    const { data, error, response } = await contractClient.POST('/datasources', { body: input })
    if (!data) return contractError(error, response)
    return data
  },

  update: async (id: string, input: Partial<DataSourceInput>): Promise<DataSource> => {
    const { data, error, response } = await contractClient.PUT('/datasources/{id}', {
      params: { path: { id } },
      body: input,
    })
    if (!data) return contractError(error, response)
    return data
  },

  delete: async (id: string): Promise<{ success: boolean }> => {
    const { data, error, response } = await contractClient.DELETE('/datasources/{id}', {
      params: { path: { id } },
    })
    if (!data) return contractError(error, response)
    return data
  },

  test: async (id: string): Promise<ConnectionResult> => {
    const { data, error, response } = await contractClient.POST('/datasources/{id}/test', {
      params: { path: { id } },
    })
    if (!data) return contractError(error, response)
    return data
  },

  /** Topologies this data source is currently attached to. */
  listAttachedTopologies: async (id: string) => {
    const { data, error, response } = await contractClient.GET('/datasources/{id}/topologies', {
      params: { path: { id } },
    })
    if (!data) return contractError(error, response)
    return data
  },

  getHosts: async (id: string) => {
    const { data, error, response } = await contractClient.GET('/datasources/{id}/hosts', {
      params: { path: { id } },
    })
    if (!data) return contractError(error, response)
    return data
  },

  getHostItems: async (id: string, hostId: string) => {
    const { data, error, response } = await contractClient.GET(
      '/datasources/{id}/hosts/{hostId}/items',
      { params: { path: { id, hostId } } },
    )
    if (!data) return contractError(error, response)
    return data
  },

  getInterfaceNeighbors: async (id: string, hostId: string) => {
    const { data, error, response } = await contractClient.GET(
      '/datasources/{id}/hosts/{hostId}/neighbors',
      { params: { path: { id, hostId } } },
    )
    if (!data) return contractError(error, response)
    return data
  },

  discoverMetrics: async (id: string, hostId: string) => {
    const { data, error, response } = await contractClient.GET(
      '/datasources/{id}/hosts/{hostId}/metrics',
      { params: { path: { id, hostId } } },
    )
    if (!data) return contractError(error, response)
    return data
  },

  getAlerts: async (id: string, options?: AlertQueryOptions): Promise<Alert[]> => {
    const { data, error, response } = await contractClient.GET('/datasources/{id}/alerts', {
      params: { path: { id }, query: alertQuery(options) },
    })
    if (!data) return contractError(error, response)
    return data
  },

  getFilterOptions: async (id: string) => {
    const { data, error, response } = await contractClient.GET('/datasources/{id}/filter-options', {
      params: { path: { id } },
    })
    if (!data) return contractError(error, response)
    return data
  },

  /**
   * Trigger an ad-hoc autoscan. If `topologyId` is provided the snapshot
   * is persisted to `topology_observations`; otherwise it 's returned but
   * not stored (useful for "test scan" previews).
   */
  scan: async (id: string, body?: { topologyId?: string; seeds?: string[] }) => {
    const { data, error, response } = await contractClient.POST('/datasources/{id}/scan', {
      params: { path: { id } },
      body: body ?? {},
    })
    if (!data) return contractError(error, response)
    return data
  },
}

// Topologies API
export const topologies = {
  list: async (): Promise<Topology[]> => {
    const { data, error, response } = await contractClient.GET('/topologies')
    if (!data) return contractError(error, response)
    return data
  },

  get: async (id: string): Promise<Topology> => {
    const { data, error, response } = await contractClient.GET('/topologies/{id}', {
      params: { path: { id } },
    })
    if (!data) return contractError(error, response)
    return data
  },

  create: async (input: TopologyInput): Promise<Topology> => {
    const { data, error, response } = await contractClient.POST('/topologies', { body: input })
    if (!data) return contractError(error, response)
    return data
  },

  update: async (id: string, input: Partial<TopologyInput>): Promise<Topology> => {
    const { data, error, response } = await contractClient.PUT('/topologies/{id}', {
      params: { path: { id } },
      body: input,
    })
    if (!data) return contractError(error, response)
    return data
  },

  delete: async (id: string): Promise<{ success: boolean }> => {
    const { data, error, response } = await contractClient.DELETE('/topologies/{id}', {
      params: { path: { id } },
    })
    if (!data) return contractError(error, response)
    return data
  },

  // The resolved mapping (metrics-binding attachments ∪ residual mapping_json).
  // Hydrate the mapping UI from this, NOT topology.mappingJson — the latter
  // misses node bindings stored as attachments.
  getMapping: async (id: string, opts?: { sourceId?: string }) => {
    const { data, error, response } = await contractClient.GET('/topologies/{id}/mapping', {
      params: { path: { id }, query: { sourceId: opts?.sourceId } },
    })
    if (!data) return contractError(error, response)
    return data
  },

  getSourceMappings: async (id: string): Promise<SourceMetricsMapping[]> => {
    const { data, error, response } = await contractClient.GET('/topologies/{id}/mapping/sources', {
      params: { path: { id } },
    })
    if (!data) return contractError(error, response)
    return data
  },

  // Orphaned mapping rows (Phase 4): entities no longer present in the current
  // resolved graph (a mapping pointing at a retired / disappeared element).
  getOrphans: async (id: string) => {
    const { data, error, response } = await contractClient.GET('/topologies/{id}/mapping/orphans', {
      params: { path: { id } },
    })
    if (!data) return contractError(error, response)
    return {
      orphans: data.orphans.map((orphan) => ({ ...orphan, payload: orphan.payload })),
    }
  },

  // Reassign an orphaned mapping to a live entity.
  reassignOrphan: async (id: string, entityId: string, toEntityId: string) => {
    const { data, error, response } = await contractClient.POST(
      '/topologies/{id}/mapping/orphans/{entityId}/reassign',
      { params: { path: { id, entityId } }, body: { toEntityId } },
    )
    if (!data) return contractError(error, response)
    return data
  },

  // Discard an orphaned mapping row.
  discardOrphan: async (id: string, entityId: string) => {
    const { data, error, response } = await contractClient.DELETE(
      '/topologies/{id}/mapping/orphans/{entityId}',
      { params: { path: { id, entityId } } },
    )
    if (!data) return contractError(error, response)
    return data
  },

  // Full registry reset: discard all stable entity ids and mapping rows.
  // DESTRUCTIVE — guard with a confirm dialog before calling.
  resetRegistry: async (id: string) => {
    const { data, error, response } = await contractClient.POST('/topologies/{id}/registry/reset', {
      params: { path: { id } },
    })
    if (!data) return contractError(error, response)
    return data
  },

  // Response is the topology PLUS `skipped`: node/link bindings the server could
  // not persist because the source didn't provide identity to anchor them.
  // Wave B-3 (#569): pass `sourceId` to write under a specific metrics source.
  // GET /mapping stays priority-merged by default; sourceId selects the
  // lossless per-source view used by auto-map and polling edits.
  updateMapping: async (id: string, mapping: MetricsMapping, opts?: { sourceId?: string }) => {
    const { data, error, response } = await contractClient.PUT('/topologies/{id}/mapping', {
      params: { path: { id } },
      body: { mapping, sourceId: opts?.sourceId },
    })
    if (!data) return contractError(error, response)
    return data
  },

  updateNodeMapping: async (
    topologyId: string,
    nodeId: string,
    mapping: { hostId?: string; hostName?: string },
    opts?: { sourceId?: string },
  ): Promise<{
    success: boolean
    topology: Topology
    nodeMapping: { hostId?: string; hostName?: string } | null
  }> => {
    const body = {
      ...mapping,
      ...(opts?.sourceId ? { sourceId: opts.sourceId } : {}),
    }
    const { data, error, response } = await contractClient.PATCH(
      '/topologies/{id}/mapping/nodes/{nodeId}',
      { params: { path: { id: topologyId, nodeId } }, body },
    )
    if (!data) return contractError(error, response)
    return data
  },

  updateLinkMapping: async (
    topologyId: string,
    linkId: string,
    mapping: { monitoredNodeId?: string; interface?: string; bandwidth?: number } | null,
    opts?: { sourceId?: string },
  ): Promise<{
    success: boolean
    topology: Topology
    linkMapping: { monitoredNodeId?: string; interface?: string; bandwidth?: number } | null
  }> => {
    const body = {
      ...(mapping ?? {}),
      ...(opts?.sourceId ? { sourceId: opts.sourceId } : {}),
    }
    const { data, error, response } = await contractClient.PATCH(
      '/topologies/{id}/mapping/links/{linkId}',
      { params: { path: { id: topologyId, linkId } }, body },
    )
    if (!data) return contractError(error, response)
    return data
  },

  clearNodeMappings: async (id: string, opts?: { sourceId?: string }) => {
    const { data, error, response } = await contractClient.DELETE(
      '/topologies/{id}/mapping/nodes',
      { params: { path: { id }, query: { sourceId: opts?.sourceId } } },
    )
    if (!data) return contractError(error, response)
    return data
  },

  clearLinkMappings: async (id: string, opts?: { sourceId?: string }) => {
    const { data, error, response } = await contractClient.DELETE(
      '/topologies/{id}/mapping/links',
      { params: { path: { id }, query: { sourceId: opts?.sourceId } } },
    )
    if (!data) return contractError(error, response)
    return data
  },

  // Wave B-3 (#569): pass `sourceId` to auto-map under a specific metrics source.
  autoMapLinks: async (id: string, body?: { overwrite?: boolean; sourceId?: string }) => {
    const { data, error, response } = await contractClient.POST(
      '/topologies/{id}/mapping/auto-map-links',
      { params: { path: { id } }, body: body ?? {} },
    )
    if (!data) return contractError(error, response)
    return data
  },

  getRender: async (
    id: string,
  ): Promise<{ nodeCount: number; edgeCount: number } | { deriving: true }> => {
    const { data, error, response } = await contractClient.GET('/topologies/{id}/render', {
      params: { path: { id } },
    })
    if (!data) return contractError(error, response)
    return data
  },

  exportFile: async (
    id: string,
    options: {
      format: 'svg' | 'png' | 'html'
      scale?: number
    },
  ): Promise<{ blob: Blob; filename: string }> => {
    const { data, error, response } = await contractClient.GET('/topologies/{id}/export', {
      params: { path: { id }, query: options },
      parseAs: 'blob',
    })
    if (!data) {
      let message = `HTTP error ${response.status}`
      if (error instanceof Blob) {
        try {
          const payload: unknown = JSON.parse(await error.text())
          if (
            payload &&
            typeof payload === 'object' &&
            'error' in payload &&
            typeof payload.error === 'string'
          ) {
            message = payload.error
          }
        } catch {
          // Preserve the status fallback for non-JSON failures.
        }
      }
      throw new ApiError(message, response.status)
    }

    const disposition = response.headers.get('Content-Disposition') ?? ''
    const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition)?.[1]
    const fallback = /filename="([^"]+)"/i.exec(disposition)?.[1]
    let filename = `topology.${options.format}`
    if (encoded) {
      try {
        filename = decodeURIComponent(encoded)
      } catch {
        filename = fallback ?? filename
      }
    } else if (fallback) {
      filename = fallback
    }
    return { blob: data, filename }
  },

  /**
   * Graph + the SERVER-BAKED drawing scene in one consistent snapshot. Every
   * viewer of a topology (its page, a dashboard widget, a shared dashboard)
   * loads this, so all show one drawing and none lays a network out on the
   * browser's main thread.
   */
  getView: (id: string): Promise<TopologyViewResponse> => fetchView(`/topologies/${id}/view`),

  /** Resolved graph = project overlay folded with each attached source's contribution. */
  getResolved: async (id: string) => {
    const { data, error, response } = await contractClient.GET('/topologies/{id}/resolved', {
      params: { path: { id } },
    })
    if (!data) return contractError(error, response)
    return data as unknown as { graph: NetworkGraph; snapshotCount: number }
  },

  /** Recent observation snapshots for this topology (counters only). */
  listObservations: async (id: string, limit?: number) => {
    const { data, error, response } = await contractClient.GET('/topologies/{id}/observations', {
      params: { path: { id }, query: { limit } },
    })
    if (!data) return contractError(error, response)
    return data
  },

  getObservation: async (id: string, obsId: string) => {
    const { data, error, response } = await contractClient.GET(
      '/topologies/{id}/observations/{obsId}',
      { params: { path: { id, obsId } } },
    )
    if (!data) return contractError(error, response)
    return data as typeof data & { graph: NetworkGraph | null }
  },

  getContext: async (id: string): Promise<TopologyContext> => {
    const { data, error, response } = await contractClient.GET('/topologies/{id}/context', {
      params: { path: { id } },
    })
    if (!data) return contractError(error, response)
    return data as unknown as TopologyContext
  },

  // Sharing
  share: async (id: string) => {
    const { data, error, response } = await contractClient.POST('/topologies/{id}/share', {
      params: { path: { id } },
    })
    if (!data) return contractError(error, response)
    return data
  },

  unshare: async (id: string) => {
    const { data, error, response } = await contractClient.DELETE('/topologies/{id}/share', {
      params: { path: { id } },
    })
    if (!data) return contractError(error, response)
    return data
  },

  // Topology-level scope (composition). Single per-topology decision: `scope` is
  // the common include/exclude criteria the resolver enforces post-merge.
  composition: {
    get: async (
      id: string,
    ): Promise<{
      scopeMode: ScopeMode
      scopeSourceId?: string
      scope: ScopeFilter
      compositionMode: CompositionMode
      /** The sources Auto takes as the boundary, as the server bakes it. */
      autoScopeSourceIds: string[]
    }> => {
      const { data, error, response } = await contractClient.GET('/topologies/{id}/composition', {
        params: { path: { id } },
      })
      if (!data) return contractError(error, response)
      return data
    },

    set: async (
      id: string,
      body: {
        scopeMode?: ScopeMode
        scopeSourceId?: string | null
        scope?: ScopeFilter
        compositionMode?: CompositionMode
      },
    ): Promise<{
      scopeMode: ScopeMode
      scopeSourceId?: string
      scope: ScopeFilter
      compositionMode: CompositionMode
      autoScopeSourceIds: string[]
    }> => {
      const { data, error, response } = await contractClient.PUT('/topologies/{id}/composition', {
        params: { path: { id } },
        body,
      })
      if (!data) return contractError(error, response)
      return data
    },
  },

  // Topology Data Sources (many-to-many)
  sources: {
    list: async (topologyId: string): Promise<TopologyDataSource[]> => {
      const { data, error, response } = await contractClient.GET(
        '/topologies/{topologyId}/sources',
        { params: { path: { topologyId } } },
      )
      if (!data) return contractError(error, response)
      return data
    },

    add: async (
      topologyId: string,
      input: TopologyDataSourceInput,
    ): Promise<TopologyDataSource | { dataSourceId: string }> => {
      const { data, error, response } = await contractClient.POST(
        '/topologies/{topologyId}/sources',
        { params: { path: { topologyId } }, body: input },
      )
      if (!data) return contractError(error, response)
      return data
    },

    update: async (
      topologyId: string,
      sourceId: string,
      updates: {
        syncMode?: SyncMode
        priority?: number
        optionsJson?: string
      },
    ): Promise<TopologyDataSource> => {
      const { data, error, response } = await contractClient.PUT(
        '/topologies/{topologyId}/sources/{sourceId}',
        { params: { path: { topologyId, sourceId } }, body: updates },
      )
      if (!data) return contractError(error, response)
      return data
    },

    remove: async (topologyId: string, sourceId: string) => {
      const { data, error, response } = await contractClient.DELETE(
        '/topologies/{topologyId}/sources/{sourceId}',
        { params: { path: { topologyId, sourceId } } },
      )
      if (!data) return contractError(error, response)
      return data
    },

    replaceAll: async (topologyId: string, sources: TopologyDataSourceInput[]) => {
      const { data, error, response } = await contractClient.PUT(
        '/topologies/{topologyId}/sources',
        { params: { path: { topologyId } }, body: { sources } },
      )
      if (!data) return contractError(error, response)
      return data
    },

    /** Start a tracked Sync-all job (202). 409 = one is already running — attach via getSyncJob. */
    syncAll: async (id: string): Promise<{ job: SyncJob }> => {
      const { data, error, response } = await contractClient.POST(
        '/topologies/{id}/sync-from-source',
        { params: { path: { id } } },
      )
      if (!data) return contractError(error, response)
      return data
    },

    /**
     * Rebuild = blank then re-sync: delete all observed source data + the cached
     * layout, then run a Sync-all so the diagram is re-derived from scratch.
     * Same tracked job + progress modal as syncAll (202; 409 = one running).
     */
    rebuild: async (id: string): Promise<{ job: SyncJob }> => {
      const { data, error, response } = await contractClient.POST('/topologies/{id}/rebuild', {
        params: { path: { id } },
      })
      if (!data) return contractError(error, response)
      return data
    },

    /** Current (or last finished) sync job — drives the progress modal + reload re-attach. */
    getSyncJob: async (id: string): Promise<{ job: SyncJob | null }> => {
      const { data, error, response } = await contractClient.GET('/topologies/{id}/sync-job', {
        params: { path: { id } },
      })
      if (!data) return contractError(error, response)
      return data
    },

    /** Cancel the in-flight sync job (fetches discarded, layout Worker terminated). */
    cancelSync: async (id: string): Promise<{ job: SyncJob | null }> => {
      const { data, error, response } = await contractClient.POST(
        '/topologies/{id}/sync-job/cancel',
        { params: { path: { id } } },
      )
      if (!data) return contractError(error, response)
      return data
    },

    /**
     * Sync exactly one attached topology source. Dispatches by
     * capability server-side (autoscan → scan, otherwise fetchTopology)
     * and records the result as an observation snapshot.
     */
    syncOne: async (topologyId: string, sourceId: string) => {
      const { data, error, response } = await contractClient.POST(
        '/topologies/{topologyId}/sources/{sourceId}/sync',
        { params: { path: { topologyId, sourceId } } },
      )
      if (!data) return contractError(error, response)
      return data as unknown as typeof data & { snapshot: { source: SourceNetwork | null } }
    },

    /** Clear a source's contribution (delete its observations); attachment stays. */
    clear: async (topologyId: string, sourceId: string) => {
      const { data, error, response } = await contractClient.POST(
        '/topologies/{topologyId}/sources/{sourceId}/clear',
        { params: { path: { topologyId, sourceId } } },
      )
      if (!data) return contractError(error, response)
      return data
    },

    /**
     * What a specific source attached to this topology last observed. `source`
     * is null when the source has no observation yet
     * (e.g. a freshly-attached source). This is what the Manual editor
     * loads — explicitly the *source 's* snapshot, not the resolved
     * project graph.
     */
    latestSnapshot: async (topologyId: string, sourceId: string) => {
      const { data, error, response } = await contractClient.GET(
        '/topologies/{topologyId}/sources/{sourceId}/latest-snapshot',
        { params: { path: { topologyId, sourceId } } },
      )
      if (!data) return contractError(error, response)
      return data as unknown as typeof data & { source: SourceNetwork | null }
    },

    /**
     * Record a new observation against a specific source. Manual
     * editor save goes through this; any caller pushing a snapshot
     * (e.g. webhook receivers) can use it too.
     */
    recordObservation: async (
      topologyId: string,
      sourceId: string,
      source: SourceNetwork,
      status?: 'ok' | 'partial' | 'failed' | 'empty',
    ): Promise<{ observation: { id: string } }> => {
      const { data, error, response } = await contractClient.POST(
        '/topologies/{topologyId}/sources/{sourceId}/observation',
        {
          params: { path: { topologyId, sourceId } },
          body: { source: source as unknown as ApiSourceNetwork, status: status ?? 'ok' },
        },
      )
      if (!data) return contractError(error, response)
      return data
    },

    /** Create-and-attach a new Manual source to a topology (no cardinality limit). */
    attachManual: async (topologyId: string): Promise<{ dataSourceId: string }> => {
      const { data, error, response } = await contractClient.POST(
        '/topologies/{topologyId}/sources',
        {
          params: { path: { topologyId } },
          body: { type: 'manual', purpose: 'topology' },
        },
      )
      if (!data) return contractError(error, response)
      if (!('dataSourceId' in data)) throw new ApiError('Invalid Manual source response', 500)
      return { dataSourceId: data.dataSourceId }
    },
  },

  /**
   * Topology display settings (whether to hide disconnected nodes). Project-level
   * presentation prefs stored on the project overlay — NOT a Manual source.
   */
  displaySettings: {
    get: async (id: string) => {
      const { data, error, response } = await contractClient.GET(
        '/topologies/{id}/display-settings',
        { params: { path: { id } } },
      )
      if (!data) return contractError(error, response)
      return data
    },
    set: async (id: string, body: { hideDisconnected?: boolean }) => {
      const { data, error, response } = await contractClient.PUT(
        '/topologies/{id}/display-settings',
        {
          params: { path: { id } },
          body: body as components['schemas']['UpdateTopologyDisplaySettings'],
        },
      )
      if (!data) return contractError(error, response)
      return data
    },
  },

  /**
   * Devices — the topology's readable devices, the credentials it uses, and the
   * last read outcome. See `apps/server/api/src/modules/devices/`.
   */
  devices: {
    list: async (id: string): Promise<DevicesView> => {
      const { data, error, response } = await contractClient.GET('/topologies/{id}/devices', {
        params: { path: { id } },
      })
      if (!data) return contractError(error, response)
      return data
    },

    /** Set a device's credential / turn its reading off. `credentialId: null` un-assigns. */
    assign: async (
      id: string,
      body: { entityIds: string[]; credentialId?: string | null; enabled?: boolean },
    ) => {
      const { data, error, response } = await contractClient.PATCH('/topologies/{id}/devices', {
        params: { path: { id } },
        body,
      })
      if (!data) return contractError(error, response)
      return data
    },

    /**
     * Read now. Omit `entityIds` to read every device. With `dryRun` nothing is
     * sent: only `plan` is meaningful (what a real read would try and read).
     */
    read: async (
      id: string,
      entityIds?: string[],
      opts: { dryRun?: boolean } = {},
    ): Promise<ReadDevicesResult> => {
      const { data, error, response } = await contractClient.POST('/topologies/{id}/devices/read', {
        params: { path: { id } },
        body: {
          ...(entityIds ? { entityIds } : {}),
          ...(opts.dryRun ? { dryRun: true } : {}),
        },
      })
      if (!data) return contractError(error, response)
      return data
    },

    /**
     * Take every reading out of the topology. Credentials and which devices they read are kept;
     * the devices wait for their next read.
     */
    clearReadings: async (id: string): Promise<{ deleted: number }> => {
      const { data, error, response } = await contractClient.DELETE(
        '/topologies/{id}/devices/readings',
        { params: { path: { id } } },
      )
      if (!data) return contractError(error, response)
      return data
    },
  },

  /**
   * Node edits made from the Devices tab: rename / reset the override of one
   * node entity, and hide / unhide a node from the diagram.
   */
  discoveryPolicy: {
    /** Set a node's name override (`label`; `null` reverts) and/or `suppressedAttachments`. */
    patch: async (
      id: string,
      body: { id: string; label?: string | null; suppressedAttachments?: string[] | null },
    ): Promise<{ success: true }> => {
      const { data, error, response } = await contractClient.PATCH(
        '/topologies/{id}/discovery-policy',
        { params: { path: { id } }, body },
      )
      if (!data) return contractError(error, response)
      return data as { success: true }
    },

    /** Hide a node (identity-keyed exclusion). resolve() drops matching clusters. */
    hide: async (id: string, identity: NodeExclusion) => {
      const { data, error, response } = await contractClient.POST(
        '/topologies/{id}/discovery-policy/exclusions',
        { params: { path: { id } }, body: identity },
      )
      if (!data) return contractError(error, response)
      return data
    },

    /** Unhide a previously hidden node. */
    unhide: async (id: string, identity: NodeExclusion) => {
      const { data, error, response } = await contractClient.DELETE(
        '/topologies/{id}/discovery-policy/exclusions',
        { params: { path: { id } }, body: identity },
      )
      if (!data) return contractError(error, response)
      return data
    },
  },
}

/** Identity used to hide/unhide a node. Mirrors `@shumoku/core`'s NodeExclusion. */
export interface NodeExclusion {
  mgmtIp?: string
  chassisId?: string
  sysName?: string
}

export type DevicesView = components['schemas']['Devices']
export type AccessMethod = DevicesView['methods'][number]
/** A credential as the topology that uses it sees it (no other topologies). */
export type TopologyCredential = components['schemas']['TopologyCredential']
/** A credential as an admin sees it, with every topology that uses it. */
export type Credential = components['schemas']['Credential']
export type CredentialUsage = TopologyCredential['usage']
export type CredentialsView = components['schemas']['Credentials']
export type UpdateCredentialResult = components['schemas']['UpdateCredentialResult']
export type TestCredentialResult = components['schemas']['TestCredentialResult']
export type Device = components['schemas']['Device']
export type ReadStatus = NonNullable<Device['lastStatus']>
export type DeviceState = Device['state']
export type ReadDevicesResult = components['schemas']['ReadDevicesResult']
export type ReadPlan = ReadDevicesResult['plan']
export type TrialSummary = ReadDevicesResult['trial']

// Settings API
export const settings = {
  get: async () => {
    const { data, error, response } = await contractClient.GET('/settings')
    if (!data) return contractError(error, response)
    return data
  },

  update: async (settings: Record<string, string>) => {
    const { data, error, response } = await contractClient.PUT('/settings', { body: settings })
    if (!data) return contractError(error, response)
    return data
  },

  getValue: async (key: string) => {
    const { data, error, response } = await contractClient.GET('/settings/{key}', {
      params: { path: { key } },
    })
    if (!data) return contractError(error, response)
    return data
  },

  setValue: async (key: string, value: string) => {
    const { data, error, response } = await contractClient.PUT('/settings/{key}', {
      params: { path: { key } },
      body: { value },
    })
    if (!data) return contractError(error, response)
    return data
  },
  delete: async (key: string) => {
    const { data, error, response } = await contractClient.DELETE('/settings/{key}', {
      params: { path: { key } },
    })
    if (!data) return contractError(error, response)
    return data
  },
}

// API tokens (admin): Bearer credentials for automation such as Terraform
export type ApiToken = components['schemas']['ApiToken']
export type ApiTokenRole = ApiToken['role']

export const apiTokens = {
  list: async () => {
    const { data, error, response } = await contractClient.GET('/admin/api-tokens')
    if (!data) return contractError(error, response)
    return data.tokens
  },
  /** Issue a token; the returned `token` is the secret, shown only once. */
  create: async (input: { name: string; role: ApiTokenRole; expiresAt?: number | null }) => {
    const { data, error, response } = await contractClient.POST('/admin/api-tokens', {
      body: input,
    })
    if (!data) return contractError(error, response)
    return data
  },
  revoke: async (id: string) => {
    const { data, error, response } = await contractClient.DELETE('/admin/api-tokens/{id}', {
      params: { path: { id } },
    })
    if (!data) return contractError(error, response)
    return data
  },
}

// Dashboards API
export const dashboards = {
  list: async (): Promise<Dashboard[]> => {
    const { data, error, response } = await contractClient.GET('/dashboards')
    if (!data) return contractError(error, response)
    return data
  },

  get: async (id: string): Promise<Dashboard> => {
    const { data, error, response } = await contractClient.GET('/dashboards/{id}', {
      params: { path: { id } },
    })
    if (!data) return contractError(error, response)
    return data
  },

  create: async (input: DashboardInput): Promise<Dashboard> => {
    const { data, error, response } = await contractClient.POST('/dashboards', { body: input })
    if (!data) return contractError(error, response)
    return data
  },

  update: async (id: string, input: Partial<DashboardInput>): Promise<Dashboard> => {
    const { data, error, response } = await contractClient.PUT('/dashboards/{id}', {
      params: { path: { id } },
      body: input,
    })
    if (!data) return contractError(error, response)
    return data
  },

  delete: async (id: string) => {
    const { data, error, response } = await contractClient.DELETE('/dashboards/{id}', {
      params: { path: { id } },
    })
    if (!data) return contractError(error, response)
    return data
  },

  share: async (id: string) => {
    const { data, error, response } = await contractClient.POST('/dashboards/{id}/share', {
      params: { path: { id } },
    })
    if (!data) return contractError(error, response)
    return data
  },

  unshare: async (id: string) => {
    const { data, error, response } = await contractClient.DELETE('/dashboards/{id}/share', {
      params: { path: { id } },
    })
    if (!data) return contractError(error, response)
    return data
  },
}

// Health check
export const health = {
  check: async () => {
    const { data, error, response } = await contractClient.GET('/health')
    if (!data) return contractError(error, response)
    return data
  },
}

export const system = {
  get: async (refresh = false): Promise<SystemInfo> => {
    const { data, error, response } = await contractClient.GET('/system', {
      params: { query: { refresh: refresh ? 'true' : 'false' } },
    })
    if (!data) return contractError(error, response)
    return data
  },
}

// Plugin types for UI
export type PluginInfo = components['schemas']['PluginInfo']

// Plugins API
export const plugins = {
  list: async () => {
    const { data, error, response } = await contractClient.GET('/plugins')
    if (!data) return contractError(error, response)
    return data
  },

  getManifest: async (id: string) => {
    const { data, error, response } = await contractClient.GET('/plugins/{id}/manifest', {
      params: { path: { id } },
    })
    if (!data) return contractError(error, response)
    return data
  },

  addByPath: async (path: string) => {
    const { data, error, response } = await contractClient.POST('/plugins', { body: { path } })
    if (!data) return contractError(error, response)
    return data
  },

  addByUrl: async (url: string, subdirectory?: string) => {
    const { data, error, response } = await contractClient.POST('/plugins', {
      body: { url, subdirectory },
    })
    if (!data) return contractError(error, response)
    return data
  },

  uploadZip: async (file: File, subdirectory?: string): Promise<PluginInfo> => {
    const formData = new FormData()
    formData.append('file', file)
    if (subdirectory) {
      formData.append('subdirectory', subdirectory)
    }

    const response = await fetch(`${BASE_URL}/plugins/upload`, {
      method: 'POST',
      body: formData,
    })

    if (!response.ok) {
      let message = `HTTP error ${response.status}`
      try {
        const data = await response.json()
        if (data.error) message = data.error
      } catch {
        /* ignore */
      }
      throw new ApiError(message, response.status)
    }

    return response.json()
  },

  setEnabled: async (id: string, enabled: boolean) => {
    const { data, error, response } = await contractClient.PATCH('/plugins/{id}', {
      params: { path: { id } },
      body: { enabled },
    })
    if (!data) return contractError(error, response)
    return data
  },

  remove: async (id: string, deleteFiles = false) => {
    const { data, error, response } = await contractClient.DELETE('/plugins/{id}', {
      params: { path: { id }, query: { deleteFiles: String(deleteFiles) } },
    })
    if (!data) return contractError(error, response)
    return data
  },

  reload: async () => {
    const { data, error, response } = await contractClient.POST('/plugins/reload')
    if (!data) return contractError(error, response)
    return data
  },
}

export const auth = {
  status: async () => {
    const { data, error, response } = await contractClient.GET('/auth/status')
    if (!data) return contractError(error, response)
    return data
  },

  setup: async (password: string) => {
    const { data, error, response } = await contractClient.POST('/auth/setup', {
      body: { password },
    })
    if (!data) return contractError(error, response)
    return data
  },

  login: async (password: string) => {
    const { data, error, response } = await contractClient.POST('/auth/login', {
      body: { password },
    })
    if (!data) return contractError(error, response)
    return data
  },

  logout: async () => {
    const { data, error, response } = await contractClient.POST('/auth/logout')
    if (!data) return contractError(error, response)
    return data
  },

  changePassword: async (currentPassword: string, newPassword: string) => {
    const { data, error, response } = await contractClient.POST('/auth/change-password', {
      body: { currentPassword, newPassword },
    })
    if (!data) return contractError(error, response)
    return data
  },
}

export const shared = {
  getDashboard: async (token: string) => {
    const { data, error, response } = await contractClient.GET('/share/dashboards/{token}', {
      params: { path: { token } },
    })
    if (!data) return contractError(error, response)
    return data
  },

  getTopology: async (token: string) => {
    const { data, error, response } = await contractClient.GET('/share/topologies/{token}', {
      params: { path: { token } },
    })
    if (!data) return contractError(error, response)
    return data
  },

  /** A shared topology's graph and the scene the Server baked. */
  getTopologyView: (token: string): Promise<TopologyViewResponse> =>
    fetchView(`/share/topologies/${token}/view`),

  /** A topology on a shared dashboard: what its widgets read, in the public shape. */
  dashboard: {
    topology: async (token: string, id: string): Promise<Topology> => {
      const { data, error, response } = await contractClient.GET(
        '/share/dashboards/{token}/topologies/{id}',
        { params: { path: { token, id } } },
      )
      if (!data) return contractError(error, response)
      return data as unknown as Topology
    },

    view: (token: string, id: string): Promise<TopologyViewResponse> =>
      fetchView(`/share/dashboards/${token}/topologies/${id}/view`),

    context: async (token: string, id: string): Promise<TopologyContext> => {
      const { data, error, response } = await contractClient.GET(
        '/share/dashboards/{token}/topologies/{id}/context',
        { params: { path: { token, id } } },
      )
      if (!data) return contractError(error, response)
      return data as unknown as TopologyContext
    },

    alerts: async (token: string, id: string, options?: AlertQueryOptions): Promise<Alert[]> => {
      const { data, error, response } = await contractClient.GET(
        '/share/dashboards/{token}/datasources/{id}/alerts',
        { params: { path: { token, id }, query: alertQuery(options) } },
      )
      if (!data) return contractError(error, response)
      return data.map((alert) => ({ ...alert, source: 'shared' }))
    },
  },
}

/**
 * Credentials — server-wide, admin-only (`admin:manage`; others get 403). A
 * topology only tries the credentials it uses. See
 * `apps/server/api/src/modules/credentials/`.
 */
export const credentials = {
  list: async (): Promise<CredentialsView> => {
    const { data, error, response } = await contractClient.GET('/credentials')
    if (!data) return contractError(error, response)
    return data
  },

  /** An identical existing credential is linked instead of duplicated (`linkedExisting`). */
  create: async (body: {
    name?: string
    method: string
    params: Record<string, string>
    topologyIds: string[]
  }) => {
    const { data, error, response } = await contractClient.POST('/credentials', { body })
    if (!data) return contractError(error, response)
    return data
  },

  /**
   * `topologyIds` is the full set of topologies that use it. An empty/omitted
   * secret keeps the stored value.
   */
  update: async (
    id: string,
    body: { name?: string; params?: Record<string, string>; topologyIds?: string[] },
  ): Promise<UpdateCredentialResult> => {
    const { data, error, response } = await contractClient.PATCH('/credentials/{id}', {
      params: { path: { id } },
      body,
    })
    if (!data) return contractError(error, response)
    return data
  },

  /** Devices using it become un-assigned. */
  delete: async (id: string) => {
    const { data, error, response } = await contractClient.DELETE('/credentials/{id}', {
      params: { path: { id } },
    })
    if (!data) return contractError(error, response)
    return data
  },

  /** Sends at most 10 probes and stores nothing. */
  test: async (body: {
    topologyId: string
    method: string
    params?: Record<string, string>
    credentialId?: string
  }): Promise<TestCredentialResult> => {
    const { data, error, response } = await contractClient.POST('/credentials/test', { body })
    if (!data) return contractError(error, response)
    return data
  },
}

// Combined API export
export const api = {
  apiTokens,
  credentials,
  dashboards,
  dataSources,
  plugins,
  topologies,
  settings,
  health,
  system,
  auth,
  shared,
}
