import type { NetworkGraph, NetworkModel } from '@shumoku/core'
import type {
  ConfigOption,
  ConnectionInfoItem,
  ConnectionResult,
  DataSourceCapability,
  DiscoveredMetric,
  Host,
  HostItem,
  Identity,
  InterfaceNeighbor,
  MetricsData,
  MetricsMapping,
  PluginConfigSchema,
  PluginManifest,
  Provenance,
  ScopeFilter,
  Snapshot,
} from '@shumoku/plugin-sdk'
import type { AuthPrincipal } from '../auth/principal.js'
import type { SourceNetwork } from '../observation/types.js'
import type { Alert, AlertQueryOptions } from '../plugins/types.js'
import type { AccessMethod } from '../services/access-methods.js'
import type { ApiTokenRole, ApiTokenView } from '../services/api-tokens.js'
import type {
  CredentialAdminView,
  CredentialEffect,
  CredentialView,
} from '../services/credentials.js'
import type { ReadPlan, TrialSummary } from '../services/deep-read-service.js'
import type { DeviceAccessPatch, DeviceState, ReadStatus } from '../services/device-access.js'
import type { ResolvedRecord } from '../services/resolved-record.js'
import type { BuildInfo, SystemInfo } from '../services/system-info.js'
import type {
  CompositionMode,
  Dashboard,
  DashboardInput,
  DataSource,
  DataSourceInput,
  ScopeMode,
  Topology,
  TopologyDataSource,
  TopologyDataSourceInput,
  TopologyInput,
} from '../types.js'

type LoosePartial<T> = { [K in keyof T]?: T[K] | undefined }

export interface DataSourceCrudService {
  list(): DataSource[]
  get(id: string): DataSource | null
  create(input: DataSourceInput): Promise<DataSource>
  update(id: string, input: LoosePartial<DataSourceInput>): Promise<DataSource | null>
  delete(id: string): boolean
}

export interface DataSourcePluginView {
  type: string
  displayName: string
  capabilities: readonly DataSourceCapability[]
  configSchema?: PluginConfigSchema
  optionsSchema?: PluginConfigSchema
}

export interface AttachedTopologyView {
  topologyId: string
  name: string
}

/** How collecting one source's alerts goes (`services/alert-collector.ts`). */
export interface AlertCollectionView {
  state: 'ok' | 'failing' | 'never' | 'off'
  lastSuccessAt: number | null
  lastAttemptAt: number | null
  lastError: string | null
  failCount: number
  openCount: number
}

export interface DataSourceOperationsService {
  listByCapability(capability: 'topology' | 'metrics' | 'alerts'): DataSource[]
  listPluginTypes(): DataSourcePluginView[]
  getConfigOptions(id: string, key: string): Promise<ConfigOption[] | null>
  getConnectionInfo(id: string, serverOrigin: string): Promise<ConnectionInfoItem[]>
  listAttachedTopologies(id: string): AttachedTopologyView[] | null
  testConnection(id: string): Promise<ConnectionResult>
  getHosts(id: string): Promise<Host[]>
  getHostItems(id: string, hostId: string): Promise<HostItem[]>
  getInterfaceNeighbors(id: string, hostId: string): Promise<InterfaceNeighbor[]>
  discoverMetrics(id: string, hostId: string): Promise<DiscoveredMetric[]>
  getFilterOptions(id: string): Promise<{
    sites: { slug: string; name: string }[]
    tags: { slug: string; name: string }[]
  } | null>
  getAlerts(id: string, options: AlertQueryOptions): Promise<Alert[] | null>
  /** How the Server's collection of a source's alerts goes; null when it does not collect it. */
  getAlertCollection(id: string): AlertCollectionView | null
  /** Collect a source's alerts now; null when it does not collect it. */
  refreshAlerts(id: string): Promise<AlertCollectionView | null>
  callNative(
    id: string,
    method: string,
    params: Record<string, unknown>,
  ): Promise<{ ok: true; result: unknown } | { ok: false; status: 400 | 404; error: string }>
}

export interface DataSourceServices {
  crud: DataSourceCrudService
  operations: DataSourceOperationsService
  scan: DataSourceScanService
}

export interface DataSourceScanService {
  scan(
    id: string,
    input: { topologyId?: string | undefined; seeds?: string[] | undefined },
  ): Promise<
    | { ok: true; snapshot: Snapshot; observation?: TopologyObservationView }
    | { ok: false; status: 400 | 404; error: string }
  >
}

export interface TopologyObservationView {
  id: string
  topologyId: string
  sourceId: string
  capturedAt: number
  status: 'ok' | 'partial' | 'failed' | 'empty'
  statusMessage?: string
  /** What the source sent, as sent. */
  source: unknown
  nodeCount: number
  linkCount: number
  portCount: number
  createdAt: number
  contributionChanged?: boolean
}

export interface TopologyCrudService {
  list(): Topology[]
  get(id: string): Topology | null
  create(input: TopologyInput): Promise<Topology>
  update(id: string, input: LoosePartial<TopologyInput>): Promise<Topology | null>
  delete(id: string): boolean
}

export interface DashboardApplicationService {
  list(): Dashboard[]
  get(id: string): Dashboard | null
  create(input: { name: string; layoutJson?: string | undefined }): Promise<Dashboard>
  update(id: string, input: LoosePartial<DashboardInput>): Dashboard | null
  delete(id: string): boolean
  share(id: string): Promise<string | null>
  unshare(id: string): boolean
}

export interface SettingsApplicationService {
  list(): Record<string, string>
  get(key: string): string | null
  setMany(settings: Record<string, string>): void
  set(key: string, value: string): void
  delete(key: string): boolean
}

export interface AuthApplicationService {
  isSetupComplete(): boolean
  getSessionPrincipal(token: string): AuthPrincipal | null
  /** The principal an API token secret stands for, or null when unknown/revoked/expired. */
  getApiTokenPrincipal(secret: string): AuthPrincipal | null
  setPassword(password: string): Promise<void>
  setInitialPassword(password: string): Promise<boolean>
  verifyPassword(password: string): Promise<boolean>
  createSession(principal?: AuthPrincipal): string
  deleteSession(token: string): void
  deleteAllSessions(): void
  checkRateLimit(clientId: string): number
  recordFailedAttempt(clientId: string): void
  clearAttempts(clientId: string): void
}

/** API tokens: Bearer credentials for automation, issued and revoked by an administrator. */
export interface ApiTokenApplicationService {
  list(): ApiTokenView[]
  /** Issue a token; `token` is the secret, returned only here. */
  create(input: {
    name: string
    role: ApiTokenRole
    createdBy: string
    expiresAt?: number | null | undefined
  }): {
    token: string
    apiToken: ApiTokenView
  }
  /** Revoke a token; false when no such token exists. */
  revoke(id: string): boolean
}

export interface PluginInfoView {
  id: string
  name: string
  version: string
  path: string
  capabilities: string[]
  configSchema?: PluginConfigSchema | undefined
  optionsSchema?: PluginConfigSchema | undefined
  enabled: boolean
  bundled: boolean
  error?: string
}

export type PluginMutationResult<T> =
  | { ok: true; value: T }
  | { ok: false; status: 400 | 404 | 500; error: string }

export interface PluginApplicationService {
  list(): PluginInfoView[]
  getManifest(id: string): Promise<PluginMutationResult<PluginManifest>>
  installFromPath(path: string): Promise<PluginMutationResult<PluginInfoView>>
  installFromUrl(url: string, subdirectory?: string): Promise<PluginMutationResult<PluginInfoView>>
  installFromZip(
    bytes: Uint8Array,
    subdirectory?: string,
  ): Promise<PluginMutationResult<PluginInfoView>>
  setEnabled(id: string, enabled: boolean): Promise<PluginMutationResult<{ success: true }>>
  remove(id: string, deleteFiles: boolean): Promise<PluginMutationResult<{ success: true }>>
  reload(): Promise<
    PluginMutationResult<{ success: true; plugins: PluginInfoView[]; count: number }>
  >
}

export interface ObservationSummaryView {
  id: string
  topologyId: string
  sourceId: string
  capturedAt: number
  status: TopologyObservationView['status']
  statusMessage?: string
  nodeCount: number
  linkCount: number
  portCount: number
  createdAt: number
}

export interface DisplaySettingsView {
  hideDisconnected: boolean
}

export interface TopologyObservationApplicationService {
  list(topologyId: string, limit: number): ObservationSummaryView[]
  get(observationId: string): TopologyObservationView | null
  latest(topologyId: string, sourceId: string): TopologyObservationView | null
  record(
    topologyId: string,
    sourceId: string,
    source: unknown,
    status: TopologyObservationView['status'],
  ): Promise<TopologyObservationView>
  resolved(topologyId: string): Promise<{ graph: NetworkGraph; snapshotCount: number } | null>
  getDisplaySettings(topologyId: string): DisplaySettingsView
  updateDisplaySettings(
    topologyId: string,
    patch: LoosePartial<DisplaySettingsView>,
  ): Promise<{ ok: true }>
}

export type TopologySourceMutationResult<T> =
  | { ok: true; value: T; status?: 200 | 201 }
  | { ok: false; status: 400 | 404 | 409 | 500; error: string }

export interface TopologySourceApplicationService {
  list(topologyId: string): TopologySourceMutationResult<TopologyDataSource[]>
  add(
    topologyId: string,
    input:
      | TopologyDataSourceInput
      | { type: 'manual'; purpose?: 'topology' | 'metrics' | undefined },
  ): Promise<TopologySourceMutationResult<TopologyDataSource | { dataSourceId: string }>>
  update(
    topologyId: string,
    attachmentId: string,
    input: LoosePartial<TopologyDataSourceInput>,
  ): TopologySourceMutationResult<TopologyDataSource>
  remove(topologyId: string, attachmentId: string): TopologySourceMutationResult<{ success: true }>
  clear(
    topologyId: string,
    sourceId: string,
  ): TopologySourceMutationResult<{ success: true; deleted: number }>
  replace(
    topologyId: string,
    sources: TopologyDataSourceInput[],
  ): Promise<TopologySourceMutationResult<TopologyDataSource[]>>
  sync(
    topologyId: string,
    sourceId: string,
  ): Promise<
    TopologySourceMutationResult<{
      observation: TopologyObservationView
      snapshot: {
        status: TopologyObservationView['status']
        statusMessage?: string
        capturedAt: number
        warnings?: string[]
        source: SourceNetwork | null
      }
    }>
  >
}

/**
 * What the Server knows of a served node beyond the drawn graph, keyed by the node's served id:
 * the attributes the device is recognized by (its configuration's), where it came from, the
 * sources' own ids and metadata. Attachments (access settings) are never in a response.
 */
export interface ResolvedNodeView {
  attributes: {
    address?: string
    addresses?: readonly string[]
    chassisId?: string
    sysName?: string
    mac?: string
  }
  provenance?: Provenance
  vendorIds?: Record<string, string>
  metadata?: Record<string, unknown>
}

/** The record served beside a graph: nodes and links by their served ids. */
export interface ResolvedRecordView {
  nodes: Record<string, ResolvedNodeView>
  links: Record<
    string,
    {
      provenance?: Provenance
      /** The record's ports of a `conflicting` line, end for end with its `from` and `to`. */
      recordedPorts?: [string | null, string | null]
    }
  >
}

export interface ParsedTopologyView {
  id: string
  name: string
  graph: NetworkGraph
  record: ResolvedRecordView
  layout: {
    nodes: Record<string, { x: number; y: number }>
    bounds: { x: number; y: number; width: number; height: number }
  }
  metrics: MetricsData
  metricsSourceId?: string
  mapping?: MetricsMapping
  stale: boolean
}

export interface TopologyRenderView {
  id: string
  name: string
  svg: string
  css: string
  viewBox: { x: number; y: number; width: number; height: number }
  nodeCount: number
  edgeCount: number
}

export type TopologyExportFormat = 'svg' | 'png' | 'html'

export interface TopologyExportOptions {
  format: TopologyExportFormat
  /** PNG output scale. */
  scale?: number | undefined
}

export interface TopologyExportArtifact {
  body: string | Uint8Array
  contentType: 'image/svg+xml' | 'image/png' | 'text/html'
  filename: string
}

export interface TopologyContextView {
  id: string
  name: string
  nodes: Array<{ id: string; label: string; type: string; identity?: Identity }>
  edges: Array<{
    id: string
    from: { nodeId: string; port?: string; portInfo?: Record<string, unknown> }
    to: { nodeId: string; port?: string; portInfo?: Record<string, unknown> }
    standard?: string
  }>
  subgraphs: NetworkGraph['subgraphs']
  metrics: MetricsData
  metricsSourceId?: string
  mapping?: MetricsMapping
}

export interface TopologyCompositionView {
  scopeMode: ScopeMode
  scopeSourceId?: string
  scope: ScopeFilter
  compositionMode: CompositionMode
  /** The sources 'auto' takes as the boundary: those holding regions, highest priority first. */
  autoScopeSourceIds: string[]
}

export type TopologyReadResult<T> =
  | { kind: 'ready'; value: T }
  | { kind: 'deriving' }
  | {
      kind: 'error'
      status: 400 | 404 | 422 | 500
      error: string
      errorPhase?: 'parse' | 'layout'
    }

export type TopologyImmediateResult<T> =
  | { kind: 'ready'; value: T }
  | { kind: 'error'; status: 400 | 404; error: string }

export interface TopologyQueryApplicationService {
  parsed(id: string): Promise<TopologyReadResult<ParsedTopologyView>>
  serializedView(id: string): Promise<TopologyReadResult<string>>
  render(id: string): Promise<TopologyReadResult<TopologyRenderView>>
  export(
    id: string,
    options: TopologyExportOptions,
  ): Promise<TopologyReadResult<TopologyExportArtifact>>
  context(id: string): Promise<TopologyReadResult<TopologyContextView>>
  getComposition(id: string): TopologyImmediateResult<TopologyCompositionView>
  updateComposition(
    id: string,
    input: LoosePartial<{
      scopeMode: ScopeMode
      scopeSourceId: string | null
      scope: ScopeFilter
      compositionMode: CompositionMode
    }>,
  ): TopologyImmediateResult<TopologyCompositionView>
}

export interface SourceMetricsMappingView {
  sourceId: string
  sourceName: string
  priority: number
  mapping: MetricsMapping
}

export interface MappingOrphanView {
  entityId: string
  kind: string
  sourceId: string
  payload: unknown
}

export type TopologyMappingResult<T> =
  | { ok: true; value: T }
  | { ok: false; status: 400 | 404 | 409 | 422 | 500; error: string }

export interface TopologyMappingApplicationService {
  get(id: string, sourceId?: string): Promise<TopologyMappingResult<MetricsMapping>>
  listSources(id: string): Promise<TopologyMappingResult<SourceMetricsMappingView[]>>
  listOrphans(id: string): Promise<TopologyMappingResult<{ orphans: MappingOrphanView[] }>>
  reassignOrphan(
    id: string,
    entityId: string,
    toEntityId: string,
  ): Promise<TopologyMappingResult<{ success: true }>>
  discardOrphan(id: string, entityId: string): TopologyMappingResult<{ success: true }>
  resetRegistry(id: string): TopologyMappingResult<{ success: true }>
  replace(
    id: string,
    mapping: MetricsMapping,
    sourceId?: string,
  ): Promise<TopologyMappingResult<Topology & { skipped: { nodes: number; links: number } }>>
  patchNode(
    id: string,
    nodeId: string,
    input: {
      hostId?: string | undefined
      hostName?: string | undefined
      sourceId?: string | undefined
    },
  ): Promise<
    TopologyMappingResult<{
      success: true
      topology: Topology
      nodeMapping: { hostId?: string; hostName?: string } | null
    }>
  >
  patchLink(
    id: string,
    linkId: string,
    input: {
      monitoredNodeId?: string | undefined
      interface?: string | undefined
      bandwidth?: number | undefined
      sourceId?: string | undefined
    } | null,
  ): Promise<
    TopologyMappingResult<{
      success: true
      topology: Topology
      linkMapping: { monitoredNodeId?: string; interface?: string; bandwidth?: number } | null
    }>
  >
  clear(
    id: string,
    kind: 'node' | 'link',
    sourceId?: string,
  ): TopologyMappingResult<{ deleted: number }>
  autoMapLinks(
    id: string,
    input: { overwrite?: boolean | undefined; sourceId?: string | undefined },
  ): Promise<
    TopologyMappingResult<{ matched: number; total: number; skipped: number; unstored: number }>
  >
}

export interface SyncJobStepView {
  key: string
  label: string
  status: 'pending' | 'running' | 'done' | 'failed' | 'skipped'
  message?: string
  nodeCount?: number
  linkCount?: number
  stage?: string
}

export interface SyncJobView {
  id: string
  topologyId: string
  state: 'running' | 'done' | 'failed' | 'cancelled'
  startedAt: number
  finishedAt?: number
  steps: SyncJobStepView[]
  cancelRequested: boolean
}

export type TopologySyncResult<T> =
  | { ok: true; value: T; status?: 200 | 202 | 409 }
  | { ok: false; status: 400 | 404 | 500; error: string }

export interface TopologySyncApplicationService {
  start(id: string, rebuild: boolean): Promise<TopologySyncResult<{ job: SyncJobView }>>
  getJob(id: string): TopologySyncResult<{ job: SyncJobView | null }>
  cancel(id: string): TopologySyncResult<{ job: SyncJobView | null }>
  share(id: string): Promise<TopologySyncResult<{ shareToken: string }>>
  unshare(id: string): TopologySyncResult<{ success: true }>
}

export interface DiscoveryPolicyApplicationService {
  getTopology(id: string): Topology | null
  getParsed(id: string): Promise<{ model: NetworkModel; record: ResolvedRecord } | null>
  clearCache(id: string): void
  readOverlay(id: string): SourceNetwork | null
  writeOverlay(id: string, overlay: SourceNetwork): Promise<void>
}

/** One device as the Devices list shows it: what it is, and how it is read. */
export interface DeviceView {
  /** The node's entity id. */
  id: string
  label: string
  mgmtIp?: string
  sysName?: string
  chassisId?: string
  vendor?: string
  model?: string
  /** The credential that reads it; absent = none yet. */
  credentialId?: string
  enabled: boolean
  /** Where the device stands, derived — see `DeviceState`. */
  state: DeviceState
  lastReadAt?: number
  lastStatus?: ReadStatus
  lastError?: string
  /** When every linked credential was tried on it and none answered. */
  triedAt?: number
  /** `probe` when Shumoku found the credential by trying; absent when a person chose it. */
  assignedBy?: 'probe'
}

export interface DeviceReadOutcomeView {
  entityId: string
  status: ReadStatus
  error?: string
}

export type DeviceResult<T> =
  | { ok: true; value: T }
  | { ok: false; status: 400 | 404 | 409 | 500; error: string }

export interface DeviceApplicationService {
  /** Methods (field lists for the credential form), the topology's credentials and devices in one read. */
  list(topologyId: string): Promise<
    DeviceResult<{
      methods: AccessMethod[]
      credentials: CredentialView[]
      devices: DeviceView[]
    }>
  >
  /** Assign a credential and/or enable/disable many devices at once. */
  assign(
    topologyId: string,
    entityIds: string[],
    patch: DeviceAccessPatch,
  ): Promise<DeviceResult<{ updated: number; skipped: string[] }>>
  /**
   * Take every reading out of the topology; credentials and which devices they read are kept,
   * the devices wait for their next read. Returns how many stored snapshots went.
   */
  clearReadings(topologyId: string): DeviceResult<{ deleted: number }>
  /**
   * Read devices now. `entityIds` null = every device. Devices without a
   * credential are first tried with each credential the topology links. `dryRun` sends nothing and only
   * returns the plan, so the operator can agree to the trial first.
   */
  read(
    topologyId: string,
    entityIds: string[] | null,
    options?: { dryRun?: boolean },
  ): Promise<
    DeviceResult<{
      plan: ReadPlan
      trial: TrialSummary
      observation: TopologyObservationView | null
      outcomes: DeviceReadOutcomeView[]
    }>
  >
}

/** Credentials are an admin surface: server-wide secrets, linked to the topologies that use them. */
export interface CredentialApplicationService {
  list(): CredentialResult<{ methods: AccessMethod[]; credentials: CredentialAdminView[] }>
  create(input: {
    name?: string | undefined
    method: string
    params?: Record<string, unknown> | undefined
    topologyIds?: string[] | undefined
  }): CredentialResult<{ linkedExisting: boolean; credential: CredentialAdminView }>
  update(
    id: string,
    patch: {
      name?: string | undefined
      params?: Record<string, unknown> | undefined
      topologyIds?: string[] | undefined
    },
  ): Promise<CredentialResult<{ credential: CredentialAdminView; effect: CredentialEffect[] }>>
  delete(id: string): Promise<CredentialResult<{ unassigned: number; topologies: number }>>
  /** Probe a sample of one topology's devices with the given credential; stores nothing. */
  test(input: {
    topologyId: string
    method: string
    params?: Record<string, unknown> | undefined
    credentialId?: string | undefined
    entityIds?: string[] | undefined
  }): Promise<CredentialResult<{ sent: number; answered: number; silent: number }>>
}

export type CredentialResult<T> = DeviceResult<T>

export type ShareReadResult<T> =
  | { ok: true; value: T }
  | { ok: false; status: 400 | 404 | 422 | 500; error: string }

export interface ShareApplicationService {
  topology(
    token: string,
    resource: 'context' | 'view' | 'render',
  ): Promise<ShareReadResult<unknown>>
  dashboard(token: string): ShareReadResult<{ id: string; name: string; layoutJson: string }>
  dashboardTopology(
    token: string,
    id: string,
    resource: 'metadata' | 'context' | 'view',
  ): Promise<ShareReadResult<unknown>>
  dashboardAlerts(
    token: string,
    id: string,
    options: AlertQueryOptions,
  ): Promise<ShareReadResult<unknown[]>>
  topologyStreamId(token: string): string | null
  dashboardTopologyStreamId(token: string, id: string): string | null
  liveSubscriberCount(): number
  latestMetrics(topologyId: string): MetricsData | null
  subscribeMetrics(topologyId: string, listener: (metrics: MetricsData) => void): () => void
  servedRevision(topologyId: string): number
  mappingVersion(topologyId: string): number
}

export type WebhookResult =
  | {
      ok: true
      value:
        | { success: true; topologyId: string; nodeCount: number; linkCount: number }
        | { success: true; alertCount: number }
    }
  | { ok: false; status: 400 | 401 | 404 | 500; error: string }

export interface WebhookApplicationService {
  handle(type: string, id: string, secret: string | null, payload: unknown): Promise<WebhookResult>
}

export interface PollSchedulerStatusView {
  running: boolean
  activePolls: number
  queuedPolls: number
  topologyCount: number
  watchedTopologies: number
  inFlightTopologies: number
  fastIntervalMs: number
  slowIntervalMs: number
  concurrencyLimit: number
}

export interface DiscoverySchedulerStatusView {
  running: boolean
  tickInFlight: boolean
  tickIntervalMs: number
  minimumSyncIntervalMs: number
}

export interface AdminStatus {
  status: 'ok' | 'degraded'
  timestamp: number
  uptimeSeconds: number
  database: {
    ready: boolean
  }
  topologies: {
    total: number
  }
  plugins: {
    registered: number
  }
  realtime: {
    webSocketClients: number
    sseSubscribers: number
  }
  schedulers: {
    metrics: PollSchedulerStatusView
    discovery: DiscoverySchedulerStatusView
  }
}

/**
 * Explicit application boundary for route dependencies.
 *
 * New route modules receive services through this object instead of importing
 * route-level singletons. Existing routes will move here incrementally.
 *
 * @public
 */
export interface AppServices {
  system: {
    getBuildInfo(): BuildInfo
    getSystemInfo(force?: boolean): Promise<SystemInfo>
  }
  admin: {
    getStatus(): AdminStatus
  }
  auth: AuthApplicationService
  apiTokens: ApiTokenApplicationService
  dataSources: DataSourceServices
  dashboards: DashboardApplicationService
  settings: SettingsApplicationService
  plugins: PluginApplicationService
  observations: TopologyObservationApplicationService
  topologySources: TopologySourceApplicationService
  topologyQueries: TopologyQueryApplicationService
  topologyMappings: TopologyMappingApplicationService
  topologySync: TopologySyncApplicationService
  discoveryPolicy: DiscoveryPolicyApplicationService
  devices: DeviceApplicationService
  credentials: CredentialApplicationService
  share: ShareApplicationService
  webhooks: WebhookApplicationService
  topologies: TopologyCrudService
}
