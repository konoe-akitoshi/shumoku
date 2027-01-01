/**
 * API Client
 * Handles all communication with the Shumoku server API
 */

import type { NetworkGraph, SourceNetwork } from '@shumoku/core'
import type { Scene } from '@shumoku/renderer'
import type {
  AppType,
  PublicAlert,
  PublicDashboard,
  SharedTopologyContext,
  TopologyRender,
} from '@shumoku/server-api/client'
import { type ClientResponse, hc, type InferRequestType, type InferResponseType } from 'hono/client'
import type { SuccessStatusCode } from 'hono/utils/http-status'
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
const client = hc<AppType>(BASE_URL)
type RecordObservationBody = InferRequestType<
  (typeof client.topologies)[':topologyId']['sources'][':sourceId']['observation']['$post']
>['json']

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

/** The body a call answers with on a 2xx status. */
type SuccessBody<R> =
  R extends ClientResponse<infer T, infer S, infer _F>
    ? S extends SuccessStatusCode
      ? T
      : never
    : never

/** Throw the API's `error` (or `message`) of a failed response, or its status. */
async function contractError(response: Response): Promise<never> {
  let message = `HTTP error ${response.status}`
  const text = await response.text()
  let error: unknown = text
  try {
    error = JSON.parse(text)
  } catch {
    // Not JSON: keep the status message.
  }
  if (typeof error === 'object' && error !== null) {
    if ('error' in error && typeof error.error === 'string') message = error.error
    else if ('message' in error && typeof error.message === 'string') message = error.message
  }
  throw new ApiError(message, response.status)
}

/** The JSON body of a 2xx response; any other status throws an `ApiError`. */
async function unwrap<R extends ClientResponse<unknown, number, string>>(
  request: Promise<R>,
): Promise<SuccessBody<R>> {
  const response = await request
  if (!response.ok) return contractError(response)
  return (await response.json()) as SuccessBody<R>
}

/** Path parameters, percent-encoded: `hc` puts them into the path as they are. */
function pathParams<P extends Record<string, string>>(params: P): P {
  return Object.fromEntries(
    Object.entries(params).map(([key, value]) => [key, encodeURIComponent(value)]),
  ) as P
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
    return unwrap(client.datasources.$get())
  },

  listByCapability: async (
    capability: 'topology' | 'metrics' | 'alerts',
  ): Promise<DataSource[]> => {
    return unwrap(
      client.datasources['by-capability'][':capability'].$get({
        param: pathParams({ capability }),
      }),
    )
  },

  getPluginTypes: async (): Promise<DataSourcePluginInfo[]> => {
    return unwrap(client.datasources.types.$get())
  },

  /** Dynamic candidates for an `optionsSource` schema field (connection-backed). */
  getConfigOptions: async (id: string, key: string) => {
    return unwrap(
      client.datasources[':id']['config-options'][':key'].$get({ param: pathParams({ id, key }) }),
    )
  },

  /** Derived, display-only connection info (e.g. webhook URL). Generic across plugins. */
  getConnectionInfo: async (id: string, origin: string) => {
    return unwrap(
      client.datasources[':id']['connection-info'].$get({
        param: pathParams({ id }),
        query: { origin },
      }),
    )
  },

  get: async (id: string): Promise<DataSource> => {
    return unwrap(client.datasources[':id'].$get({ param: pathParams({ id }) }))
  },

  create: async (input: DataSourceInput): Promise<DataSource> => {
    return unwrap(client.datasources.$post({ json: input }))
  },

  update: async (id: string, input: Partial<DataSourceInput>): Promise<DataSource> => {
    return unwrap(client.datasources[':id'].$put({ param: pathParams({ id }), json: input }))
  },

  delete: async (id: string): Promise<{ success: boolean }> => {
    return unwrap(client.datasources[':id'].$delete({ param: pathParams({ id }) }))
  },

  test: async (id: string): Promise<ConnectionResult> => {
    return unwrap(client.datasources[':id'].test.$post({ param: pathParams({ id }) }))
  },

  /** Topologies this data source is currently attached to. */
  listAttachedTopologies: async (id: string) => {
    return unwrap(client.datasources[':id'].topologies.$get({ param: pathParams({ id }) }))
  },

  getHosts: async (id: string) => {
    return unwrap(client.datasources[':id'].hosts.$get({ param: pathParams({ id }) }))
  },

  getHostItems: async (id: string, hostId: string) => {
    return unwrap(
      client.datasources[':id'].hosts[':hostId'].items.$get({ param: pathParams({ id, hostId }) }),
    )
  },

  getInterfaceNeighbors: async (id: string, hostId: string) => {
    return unwrap(
      client.datasources[':id'].hosts[':hostId'].neighbors.$get({
        param: pathParams({ id, hostId }),
      }),
    )
  },

  discoverMetrics: async (id: string, hostId: string) => {
    return unwrap(
      client.datasources[':id'].hosts[':hostId'].metrics.$get({
        param: pathParams({ id, hostId }),
      }),
    )
  },

  getAlerts: async (id: string, options?: AlertQueryOptions): Promise<Alert[]> => {
    return unwrap(
      client.datasources[':id'].alerts.$get({
        param: pathParams({ id }),
        query: alertQuery(options),
      }),
    )
  },

  getFilterOptions: async (id: string) => {
    return unwrap(client.datasources[':id']['filter-options'].$get({ param: pathParams({ id }) }))
  },

  /**
   * Trigger an ad-hoc autoscan. If `topologyId` is provided the snapshot
   * is persisted to `topology_observations`; otherwise it 's returned but
   * not stored (useful for "test scan" previews).
   */
  scan: async (id: string, body?: { topologyId?: string; seeds?: string[] }) => {
    return unwrap(
      client.datasources[':id'].scan.$post({ param: pathParams({ id }), json: body ?? {} }),
    )
  },
}

// Topologies API
export const topologies = {
  list: async (): Promise<Topology[]> => {
    return unwrap(client.topologies.$get())
  },

  get: async (id: string): Promise<Topology> => {
    return unwrap(client.topologies[':id'].$get({ param: pathParams({ id }) }))
  },

  create: async (input: TopologyInput): Promise<Topology> => {
    return unwrap(client.topologies.$post({ json: input }))
  },

  update: async (id: string, input: Partial<TopologyInput>): Promise<Topology> => {
    return unwrap(client.topologies[':id'].$put({ param: pathParams({ id }), json: input }))
  },

  delete: async (id: string): Promise<{ success: boolean }> => {
    return unwrap(client.topologies[':id'].$delete({ param: pathParams({ id }) }))
  },

  // The resolved mapping (metrics-binding attachments ∪ residual mapping_json).
  // Hydrate the mapping UI from this, NOT topology.mappingJson — the latter
  // misses node bindings stored as attachments.
  getMapping: async (id: string, opts?: { sourceId?: string }) => {
    return unwrap(
      client.topologies[':id'].mapping.$get({
        param: pathParams({ id }),
        query: { sourceId: opts?.sourceId },
      }),
    )
  },

  getSourceMappings: async (id: string): Promise<SourceMetricsMapping[]> => {
    return unwrap(client.topologies[':id'].mapping.sources.$get({ param: pathParams({ id }) }))
  },

  // Orphaned mapping rows (Phase 4): entities no longer present in the current
  // resolved graph (a mapping pointing at a retired / disappeared element).
  getOrphans: async (id: string) => {
    const data = await unwrap(
      client.topologies[':id'].mapping.orphans.$get({ param: pathParams({ id }) }),
    )
    return {
      orphans: data.orphans.map((orphan) => ({ ...orphan, payload: orphan.payload })),
    }
  },

  // Reassign an orphaned mapping to a live entity.
  reassignOrphan: async (id: string, entityId: string, toEntityId: string) => {
    return unwrap(
      client.topologies[':id'].mapping.orphans[':entityId'].reassign.$post({
        param: pathParams({ id, entityId }),
        json: { toEntityId },
      }),
    )
  },

  // Discard an orphaned mapping row.
  discardOrphan: async (id: string, entityId: string) => {
    return unwrap(
      client.topologies[':id'].mapping.orphans[':entityId'].$delete({
        param: pathParams({ id, entityId }),
      }),
    )
  },

  // Full registry reset: discard all stable entity ids and mapping rows.
  // DESTRUCTIVE — guard with a confirm dialog before calling.
  resetRegistry: async (id: string) => {
    return unwrap(client.topologies[':id'].registry.reset.$post({ param: pathParams({ id }) }))
  },

  // Response is the topology PLUS `skipped`: node/link bindings the server could
  // not persist because the source didn't provide identity to anchor them.
  // Wave B-3 (#569): pass `sourceId` to write under a specific metrics source.
  // GET /mapping stays priority-merged by default; sourceId selects the
  // lossless per-source view used by auto-map and polling edits.
  updateMapping: async (id: string, mapping: MetricsMapping, opts?: { sourceId?: string }) => {
    return unwrap(
      client.topologies[':id'].mapping.$put({
        param: pathParams({ id }),
        json: { mapping, sourceId: opts?.sourceId },
      }),
    )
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
    return unwrap(
      client.topologies[':id'].mapping.nodes[':nodeId'].$patch({
        param: pathParams({ id: topologyId, nodeId }),
        json: body,
      }),
    )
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
    return unwrap(
      client.topologies[':id'].mapping.links[':linkId'].$patch({
        param: pathParams({ id: topologyId, linkId }),
        json: body,
      }),
    )
  },

  clearNodeMappings: async (id: string, opts?: { sourceId?: string }) => {
    return unwrap(
      client.topologies[':id'].mapping.nodes.$delete({
        param: pathParams({ id }),
        query: { sourceId: opts?.sourceId },
      }),
    )
  },

  clearLinkMappings: async (id: string, opts?: { sourceId?: string }) => {
    return unwrap(
      client.topologies[':id'].mapping.links.$delete({
        param: pathParams({ id }),
        query: { sourceId: opts?.sourceId },
      }),
    )
  },

  // Wave B-3 (#569): pass `sourceId` to auto-map under a specific metrics source.
  autoMapLinks: async (id: string, body?: { overwrite?: boolean; sourceId?: string }) => {
    return unwrap(
      client.topologies[':id'].mapping['auto-map-links'].$post({
        param: pathParams({ id }),
        json: body ?? {},
      }),
    )
  },

  getRender: async (
    id: string,
  ): Promise<{ nodeCount: number; edgeCount: number } | { deriving: true }> => {
    const data = await unwrap(client.topologies[':id'].render.$get({ param: pathParams({ id }) }))
    return data as TopologyRender | { deriving: true }
  },

  exportFile: async (
    id: string,
    options: {
      format: 'svg' | 'png' | 'html'
      scale?: number
    },
  ): Promise<{ blob: Blob; filename: string }> => {
    const response = await client.topologies[':id'].export.$get({
      param: pathParams({ id }),
      query: {
        format: options.format,
        scale: options.scale === undefined ? undefined : String(options.scale),
      },
    })
    if (!response.ok) throw new ApiError(`HTTP error ${response.status}`, response.status)
    const data = await response.blob()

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
    const data = await unwrap(client.topologies[':id'].resolved.$get({ param: pathParams({ id }) }))
    return data as unknown as { graph: NetworkGraph; snapshotCount: number }
  },

  /** Recent observation snapshots for this topology (counters only). */
  listObservations: async (id: string, limit?: number) => {
    return unwrap(
      client.topologies[':id'].observations.$get({ param: pathParams({ id }), query: { limit } }),
    )
  },

  getObservation: async (id: string, obsId: string) => {
    const data = await unwrap(
      client.topologies[':id'].observations[':obsId'].$get({ param: pathParams({ id, obsId }) }),
    )
    return data as typeof data & { graph: NetworkGraph | null }
  },

  getContext: async (id: string): Promise<TopologyContext> => {
    const data = await unwrap(client.topologies[':id'].context.$get({ param: pathParams({ id }) }))
    return data as unknown as TopologyContext
  },

  // Sharing
  share: async (id: string) => {
    return unwrap(client.topologies[':id'].share.$post({ param: pathParams({ id }) }))
  },

  unshare: async (id: string) => {
    return unwrap(client.topologies[':id'].share.$delete({ param: pathParams({ id }) }))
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
      return unwrap(client.topologies[':id'].composition.$get({ param: pathParams({ id }) }))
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
      return unwrap(
        client.topologies[':id'].composition.$put({ param: pathParams({ id }), json: body }),
      )
    },
  },

  // Topology Data Sources (many-to-many)
  sources: {
    list: async (topologyId: string): Promise<TopologyDataSource[]> => {
      return unwrap(
        client.topologies[':topologyId'].sources.$get({ param: pathParams({ topologyId }) }),
      )
    },

    add: async (
      topologyId: string,
      input: TopologyDataSourceInput,
    ): Promise<TopologyDataSource | { dataSourceId: string }> => {
      return unwrap(
        client.topologies[':topologyId'].sources.$post({
          param: pathParams({ topologyId }),
          json: input,
        }),
      )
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
      return unwrap(
        client.topologies[':topologyId'].sources[':sourceId'].$put({
          param: pathParams({ topologyId, sourceId }),
          json: updates,
        }),
      )
    },

    remove: async (topologyId: string, sourceId: string) => {
      return unwrap(
        client.topologies[':topologyId'].sources[':sourceId'].$delete({
          param: pathParams({ topologyId, sourceId }),
        }),
      )
    },

    replaceAll: async (topologyId: string, sources: TopologyDataSourceInput[]) => {
      return unwrap(
        client.topologies[':topologyId'].sources.$put({
          param: pathParams({ topologyId }),
          json: { sources },
        }),
      )
    },

    /** Start a tracked Sync-all job (202). 409 = one is already running — attach via getSyncJob. */
    syncAll: async (id: string): Promise<{ job: SyncJob }> => {
      return unwrap(
        client.topologies[':id']['sync-from-source'].$post({ param: pathParams({ id }) }),
      )
    },

    /**
     * Rebuild = blank then re-sync: delete all observed source data + the cached
     * layout, then run a Sync-all so the diagram is re-derived from scratch.
     * Same tracked job + progress modal as syncAll (202; 409 = one running).
     */
    rebuild: async (id: string): Promise<{ job: SyncJob }> => {
      return unwrap(client.topologies[':id'].rebuild.$post({ param: pathParams({ id }) }))
    },

    /** Current (or last finished) sync job — drives the progress modal + reload re-attach. */
    getSyncJob: async (id: string): Promise<{ job: SyncJob | null }> => {
      return unwrap(client.topologies[':id']['sync-job'].$get({ param: pathParams({ id }) }))
    },

    /** Cancel the in-flight sync job (fetches discarded, layout Worker terminated). */
    cancelSync: async (id: string): Promise<{ job: SyncJob | null }> => {
      return unwrap(
        client.topologies[':id']['sync-job'].cancel.$post({ param: pathParams({ id }) }),
      )
    },

    /**
     * Sync exactly one attached topology source. Dispatches by
     * capability server-side (autoscan → scan, otherwise fetchTopology)
     * and records the result as an observation snapshot.
     */
    syncOne: async (topologyId: string, sourceId: string) => {
      const data = await unwrap(
        client.topologies[':topologyId'].sources[':sourceId'].sync.$post({
          param: pathParams({ topologyId, sourceId }),
        }),
      )
      return data as unknown as typeof data & { snapshot: { source: SourceNetwork | null } }
    },

    /** Clear a source's contribution (delete its observations); attachment stays. */
    clear: async (topologyId: string, sourceId: string) => {
      return unwrap(
        client.topologies[':topologyId'].sources[':sourceId'].clear.$post({
          param: pathParams({ topologyId, sourceId }),
        }),
      )
    },

    /**
     * What a specific source attached to this topology last observed. `source`
     * is null when the source has no observation yet
     * (e.g. a freshly-attached source). This is what the Manual editor
     * loads — explicitly the *source 's* snapshot, not the resolved
     * project graph.
     */
    latestSnapshot: async (topologyId: string, sourceId: string) => {
      const data = await unwrap(
        client.topologies[':topologyId'].sources[':sourceId']['latest-snapshot'].$get({
          param: pathParams({ topologyId, sourceId }),
        }),
      )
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
      return unwrap(
        client.topologies[':topologyId'].sources[':sourceId'].observation.$post({
          param: pathParams({ topologyId, sourceId }),
          json: {
            source: source as unknown as RecordObservationBody['source'],
            status: status ?? 'ok',
          },
        }),
      )
    },

    /** Create-and-attach a new Manual source to a topology (no cardinality limit). */
    attachManual: async (topologyId: string): Promise<{ dataSourceId: string }> => {
      const data = await unwrap(
        client.topologies[':topologyId'].sources.$post({
          param: pathParams({ topologyId }),
          json: { type: 'manual', purpose: 'topology' },
        }),
      )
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
      return unwrap(
        client.topologies[':id']['display-settings'].$get({ param: pathParams({ id }) }),
      )
    },
    set: async (id: string, body: { hideDisconnected?: boolean }) => {
      return unwrap(
        client.topologies[':id']['display-settings'].$put({
          param: pathParams({ id }),
          json: body,
        }),
      )
    },
  },

  /**
   * Devices — the topology's readable devices, the credentials it uses, and the
   * last read outcome. See `apps/server/api/src/modules/devices/`.
   */
  devices: {
    list: async (id: string): Promise<DevicesView> => {
      return unwrap(client.topologies[':id'].devices.$get({ param: pathParams({ id }) }))
    },

    /** Set a device's credential / turn its reading off. `credentialId: null` un-assigns. */
    assign: async (
      id: string,
      body: { entityIds: string[]; credentialId?: string | null; enabled?: boolean },
    ) => {
      return unwrap(
        client.topologies[':id'].devices.$patch({ param: pathParams({ id }), json: body }),
      )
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
      return unwrap(
        client.topologies[':id'].devices.read.$post({
          param: pathParams({ id }),
          json: {
            ...(entityIds ? { entityIds } : {}),
            ...(opts.dryRun ? { dryRun: true } : {}),
          },
        }),
      )
    },

    /**
     * Take every reading out of the topology. Credentials and which devices they read are kept;
     * the devices wait for their next read.
     */
    clearReadings: async (id: string): Promise<{ deleted: number }> => {
      return unwrap(
        client.topologies[':id'].devices.readings.$delete({ param: pathParams({ id }) }),
      )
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
      const data = await unwrap(
        client.topologies[':id']['discovery-policy'].$patch({
          param: pathParams({ id }),
          json: body,
        }),
      )
      return data as { success: true }
    },

    /** Hide a node (identity-keyed exclusion). resolve() drops matching clusters. */
    hide: async (id: string, identity: NodeExclusion) => {
      return unwrap(
        client.topologies[':id']['discovery-policy'].exclusions.$post({
          param: pathParams({ id }),
          json: identity,
        }),
      )
    },

    /** Unhide a previously hidden node. */
    unhide: async (id: string, identity: NodeExclusion) => {
      return unwrap(
        client.topologies[':id']['discovery-policy'].exclusions.$delete({
          param: pathParams({ id }),
          json: identity,
        }),
      )
    },
  },
}

/** Identity used to hide/unhide a node. Mirrors `@shumoku/core`'s NodeExclusion. */
export interface NodeExclusion {
  mgmtIp?: string
  chassisId?: string
  sysName?: string
}

export type DevicesView = InferResponseType<
  (typeof client.topologies)[':id']['devices']['$get'],
  200
>
export type AccessMethod = DevicesView['methods'][number]
/** A credential as the topology that uses it sees it (no other topologies). */
export type TopologyCredential = DevicesView['credentials'][number]
/** A credential as an admin sees it, with every topology that uses it. */
export type Credential = CredentialsView['credentials'][number]
export type CredentialUsage = TopologyCredential['usage']
export type CredentialsView = InferResponseType<typeof client.credentials.$get, 200>
export type UpdateCredentialResult = InferResponseType<
  (typeof client.credentials)[':id']['$patch'],
  200
>
export type TestCredentialResult = InferResponseType<typeof client.credentials.test.$post, 200>
export type Device = DevicesView['devices'][number]
export type ReadStatus = NonNullable<Device['lastStatus']>
export type DeviceState = Device['state']
export type ReadDevicesResult = InferResponseType<
  (typeof client.topologies)[':id']['devices']['read']['$post'],
  200
>
export type ReadPlan = ReadDevicesResult['plan']
export type TrialSummary = ReadDevicesResult['trial']

// Settings API
export const settings = {
  get: async () => {
    return unwrap(client.settings.$get())
  },

  update: async (settings: Record<string, string>) => {
    return unwrap(client.settings.$put({ json: settings }))
  },

  getValue: async (key: string) => {
    return unwrap(client.settings[':key'].$get({ param: pathParams({ key }) }))
  },

  setValue: async (key: string, value: string) => {
    return unwrap(client.settings[':key'].$put({ param: pathParams({ key }), json: { value } }))
  },
  delete: async (key: string) => {
    return unwrap(client.settings[':key'].$delete({ param: pathParams({ key }) }))
  },
}

// API tokens (admin): Bearer credentials for automation such as Terraform
export type ApiToken = InferResponseType<
  (typeof client.admin)['api-tokens']['$get'],
  200
>['tokens'][number]
export type ApiTokenRole = ApiToken['role']

export const apiTokens = {
  list: async () => {
    const data = await unwrap(client.admin['api-tokens'].$get())
    return data.tokens
  },
  /** Issue a token; the returned `token` is the secret, shown only once. */
  create: async (input: { name: string; role: ApiTokenRole; expiresAt?: number | null }) => {
    return unwrap(client.admin['api-tokens'].$post({ json: input }))
  },
  revoke: async (id: string) => {
    return unwrap(client.admin['api-tokens'][':id'].$delete({ param: pathParams({ id }) }))
  },
}

// Dashboards API
export const dashboards = {
  list: async (): Promise<Dashboard[]> => {
    return unwrap(client.dashboards.$get())
  },

  get: async (id: string): Promise<Dashboard> => {
    return unwrap(client.dashboards[':id'].$get({ param: pathParams({ id }) }))
  },

  create: async (input: DashboardInput): Promise<Dashboard> => {
    return unwrap(client.dashboards.$post({ json: input }))
  },

  update: async (id: string, input: Partial<DashboardInput>): Promise<Dashboard> => {
    return unwrap(client.dashboards[':id'].$put({ param: pathParams({ id }), json: input }))
  },

  delete: async (id: string) => {
    return unwrap(client.dashboards[':id'].$delete({ param: pathParams({ id }) }))
  },

  share: async (id: string) => {
    return unwrap(client.dashboards[':id'].share.$post({ param: pathParams({ id }) }))
  },

  unshare: async (id: string) => {
    return unwrap(client.dashboards[':id'].share.$delete({ param: pathParams({ id }) }))
  },
}

// Health check
export const health = {
  check: async () => {
    return unwrap(client.health.$get())
  },
}

export const system = {
  get: async (refresh = false): Promise<SystemInfo> => {
    return unwrap(client.system.$get({ query: { refresh: refresh ? 'true' : 'false' } }))
  },
}

// Plugin types for UI
export type PluginInfo = InferResponseType<typeof client.plugins.$get, 200>[number]

// Plugins API
export const plugins = {
  list: async () => {
    return unwrap(client.plugins.$get())
  },

  getManifest: async (id: string) => {
    return unwrap(client.plugins[':id'].manifest.$get({ param: pathParams({ id }) }))
  },

  addByPath: async (path: string) => {
    return unwrap(client.plugins.$post({ json: { path } }))
  },

  addByUrl: async (url: string, subdirectory?: string) => {
    return unwrap(client.plugins.$post({ json: { url, subdirectory } }))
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
    return unwrap(client.plugins[':id'].$patch({ param: pathParams({ id }), json: { enabled } }))
  },

  remove: async (id: string, deleteFiles = false) => {
    return unwrap(
      client.plugins[':id'].$delete({
        param: pathParams({ id }),
        query: { deleteFiles: String(deleteFiles) },
      }),
    )
  },

  reload: async () => {
    return unwrap(client.plugins.reload.$post())
  },
}

export const auth = {
  status: async () => {
    return unwrap(client.auth.status.$get())
  },

  setup: async (password: string) => {
    return unwrap(client.auth.setup.$post({ json: { password } }))
  },

  login: async (password: string) => {
    return unwrap(client.auth.login.$post({ json: { password } }))
  },

  logout: async () => {
    return unwrap(client.auth.logout.$post())
  },

  changePassword: async (currentPassword: string, newPassword: string) => {
    return unwrap(client.auth['change-password'].$post({ json: { currentPassword, newPassword } }))
  },
}

export const shared = {
  getDashboard: async (token: string) => {
    const data = await unwrap(
      client.share.dashboards[':token'].$get({ param: pathParams({ token }) }),
    )
    return data as PublicDashboard
  },

  getTopology: async (token: string) => {
    const data = await unwrap(
      client.share.topologies[':token'].$get({ param: pathParams({ token }) }),
    )
    return data as SharedTopologyContext
  },

  /** A shared topology's graph and the scene the Server baked. */
  getTopologyView: (token: string): Promise<TopologyViewResponse> =>
    fetchView(`/share/topologies/${token}/view`),

  /** A topology on a shared dashboard: what its widgets read, in the public shape. */
  dashboard: {
    topology: async (token: string, id: string): Promise<Topology> => {
      const data = await unwrap(
        client.share.dashboards[':token'].topologies[':id'].$get({
          param: pathParams({ token, id }),
        }),
      )
      return data as unknown as Topology
    },

    view: (token: string, id: string): Promise<TopologyViewResponse> =>
      fetchView(`/share/dashboards/${token}/topologies/${id}/view`),

    context: async (token: string, id: string): Promise<TopologyContext> => {
      const data = await unwrap(
        client.share.dashboards[':token'].topologies[':id'].context.$get({
          param: pathParams({ token, id }),
        }),
      )
      return data as unknown as TopologyContext
    },

    alerts: async (token: string, id: string, options?: AlertQueryOptions): Promise<Alert[]> => {
      const data = await unwrap(
        client.share.dashboards[':token'].datasources[':id'].alerts.$get({
          param: pathParams({ token, id }),
          query: alertQuery(options),
        }),
      )
      return (data as PublicAlert[]).map(({ host, nodeId, endTime, ...rest }) => ({
        ...rest,
        ...(host !== undefined ? { host } : {}),
        ...(nodeId !== undefined ? { nodeId } : {}),
        ...(endTime !== undefined ? { endTime } : {}),
        source: 'shared',
      }))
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
    return unwrap(client.credentials.$get())
  },

  /** An identical existing credential is linked instead of duplicated (`linkedExisting`). */
  create: async (body: {
    name?: string
    method: string
    params: Record<string, string>
    topologyIds: string[]
  }) => {
    return unwrap(client.credentials.$post({ json: body }))
  },

  /**
   * `topologyIds` is the full set of topologies that use it. An empty/omitted
   * secret keeps the stored value.
   */
  update: async (
    id: string,
    body: { name?: string; params?: Record<string, string>; topologyIds?: string[] },
  ): Promise<UpdateCredentialResult> => {
    return unwrap(client.credentials[':id'].$patch({ param: pathParams({ id }), json: body }))
  },

  /** Devices using it become un-assigned. */
  delete: async (id: string) => {
    return unwrap(client.credentials[':id'].$delete({ param: pathParams({ id }) }))
  },

  /** Sends at most 10 probes and stores nothing. */
  test: async (body: {
    topologyId: string
    method: string
    params?: Record<string, string>
    credentialId?: string
  }): Promise<TestCredentialResult> => {
    return unwrap(client.credentials.test.$post({ json: body }))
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
