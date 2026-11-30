// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only
// For commercial licensing, contact: contact@shumoku.dev

/**
 * Plugin Type Definitions
 *
 * Base interfaces for data source plugins.
 * External plugins can import these types without server dependencies.
 */

import type { SourceNetwork } from './models/network-model.js'
import type { Identity } from './models/types.js'

// ============================================
// Capability Types
// ============================================

/**
 * The capabilities the host knows how to dispatch to. Each maps to a required
 * instance method (see `CAPABILITY_METHOD`).
 */
export type KnownDataSourceCapability =
  | 'topology' // Can provide the network it discovered (SourceNetwork)
  | 'metrics' // Can provide MetricsData
  | 'hosts' // Can list hosts (for mapping UI)
  | 'alerts' // Can provide alerts from monitoring system
  | 'autoscan' // Can perform seed-crawl network discovery (SNMP/LLDP etc.)
  | 'device-read' // Can read the devices the host hands it, each with its own credential

/**
 * Capabilities a data source plugin can provide.
 *
 * OPEN set (decision 3): the known values get IDE autocomplete and host
 * dispatch wiring, but any string is accepted so a new plugin can advertise a
 * capability the host doesn't recognize yet. Unknown capabilities are
 * gracefully ignored, never rejected — adding one must not require a core edit.
 */
export type DataSourceCapability = KnownDataSourceCapability | (string & {})

// ============================================
// Common Types
// ============================================

export interface ConnectionResult {
  success: boolean
  message: string
  version?: string
  /** Non-critical warnings (e.g., insecure HTTP connection) */
  warnings?: string[]
}

export interface Host {
  id: string
  name: string
  displayName?: string
  status?: 'up' | 'down' | 'unknown'
  ip?: string
  /**
   * Device-identifying keys (mgmtIp / chassisId / sysName / vendorIds),
   * translated into core's neutral `Identity` at the plugin boundary.
   * Lets the mapping UI match a topology node to this host deterministically
   * (e.g. node.identity.mgmtIp === host.identity.mgmtIp) instead of relying
   * only on fuzzy name matching. Optional — plugins fill what they can.
   */
  identity?: Identity
}

export interface HostItem {
  id: string
  hostId: string
  name: string
  key: string
  lastValue?: string
  unit?: string
  /** Extracted interface name (e.g., "GigabitEthernet0/0", "eth0") */
  interfaceName?: string
  /**
   * Interface identity (ifName / ifIndex / mac) for this item's port,
   * translated into core's neutral `Identity`. The durable match key for a
   * link metrics binding: the server resolves a binding's `interfaceIdentity`
   * against this list to find the current item, so a provider-side interface
   * rename re-resolves instead of breaking. Optional — plugins fill what they
   * can; name-only sources leave it unset (weaker, name-based matching).
   */
  interfaceIdentity?: Identity
  /** Traffic direction */
  direction?: 'in' | 'out'
}

/**
 * A device's view of what sits on the far end of one of its interfaces,
 * derived from neighbour discovery (LLDP/CDP). Lets link mapping bind a
 * topology link `A↔B` to the exact interface on A that faces B — by the peer's
 * identity, not by fuzzy interface-name matching. Plugins translate their
 * upstream's neighbour data into this neutral shape.
 */
export interface InterfaceNeighbor {
  /** Local interface the neighbour is seen on (matches `HostItem.interfaceName`). */
  localInterface: string
  /**
   * Identity of the local interface (ifName / ifIndex / mac). Lets a link
   * binding key on identity rather than the `localInterface` name string, so
   * the binding survives a provider-side rename. Optional.
   */
  localInterfaceIdentity?: Identity
  /** Neighbour's system name (e.g. LLDP remote sysName), if reported. */
  remoteSysName?: string
  /** Neighbour's chassis id (e.g. LLDP remote chassisId), if reported. */
  remoteChassisId?: string
  /** Neighbour's own port id/name, for disambiguating parallel links. */
  remotePortId?: string
}

/**
 * A metric discovered from a data source for a specific host.
 *
 * The "All metrics" tab in the mapping UI dumps these for browsing —
 * the contract is intentionally just the bits the UI renders: a name,
 * a current value, optional labels for sub-dimensions, and a help blurb.
 * Plugin-specific metadata (Prometheus type, Zabbix value_type, SNMP OID,
 * …) can ride in `labels` if the plugin wants to surface it.
 */
export interface DiscoveredMetric {
  /** Metric name (e.g., "ifHCInOctets", "node_cpu_seconds_total") */
  name: string
  /** Labels associated with this metric */
  labels: Record<string, string>
  /**
   * Current value. Widened beyond `number` because the "All metrics"
   * tab is a dump of *everything* a plugin can surface — numeric gauges
   * coexist with categorical attributes (model strings, link state
   * tokens, boolean health flags). UI branches on `typeof value`.
   */
  value: number | string | boolean
  /** Human-readable description (from HELP) */
  help?: string
}

// ============================================
// Base Plugin Interface
// ============================================

/**
 * Base interface all data source plugins must implement
 */
export interface DataSourcePlugin {
  /** Unique plugin type identifier */
  readonly type: string

  /** Human-readable name */
  readonly displayName: string

  /** List of capabilities this plugin provides */
  readonly capabilities: readonly DataSourceCapability[]

  /** Initialize the plugin with configuration */
  initialize(config: unknown): void

  /** Test connection to the data source */
  testConnection(): Promise<ConnectionResult>

  /** Clean up resources */
  dispose?(): void
}

// ============================================
// Metrics Types
// ============================================

/**
 * Recognized node / link status values. Plugins are encouraged to map
 * their native states onto these so the renderer's NodeStatusOverlay
 * (which has CSS for all five) can light up the right indicator.
 */
export type MetricsStatus = 'up' | 'down' | 'unknown' | 'warning' | 'degraded'

/**
 * Health of the monitoring path itself — orthogonal to `status` (which is the
 * device's operational state). Lets the UI distinguish "device is down" from
 * "we can't reach the device to find out".
 *
 * - `healthy`: monitoring is collecting data
 * - `degraded`: at least one redundant monitoring path is healthy and at
 *   least one other path is failing or pending
 * - `failing`: monitoring has tried and explicitly failed (e.g. SNMP timeout,
 *   agent unreachable). The reported `status` is best-effort.
 * - `pending`: monitoring hasn't reached a verdict yet (e.g. host just added,
 *   first poll not run, or backoff)
 * - `paused`: monitoring intentionally muted by the operator (maintenance
 *   window, host disabled). Not an error condition.
 */
export type MonitoringHealth = 'healthy' | 'degraded' | 'failing' | 'pending' | 'paused'

/** One plugin's unaggregated observation of a node. */
export interface NodeMetricSample {
  status: MetricsStatus
  /** State of the monitoring path (not the device). Omit if irrelevant. */
  monitoring?: MonitoringHealth
  /** Short human-readable reason when `monitoring !== 'healthy'`. */
  monitoringError?: string
  cpu?: number
  memory?: number
  lastSeen?: number
}

/** One plugin's unaggregated observation of a link. */
export interface LinkMetricSample {
  status: MetricsStatus
  utilization?: number // Legacy: max of in/out for backward compatibility
  inUtilization?: number // Incoming direction utilization (0-100)
  outUtilization?: number // Outgoing direction utilization (0-100)
  inBps?: number
  outBps?: number
}

/** Identifies the attached datasource that produced an observation. */
export interface MetricsObservationSource {
  id: string
  name: string
  type: string
}

export interface NodeMetricObservation {
  source: MetricsObservationSource
  timestamp: number
  sample: NodeMetricSample
}

export interface LinkMetricObservation {
  source: MetricsObservationSource
  timestamp: number
  sample: LinkMetricSample
}

/** Order-independent summary of the monitoring paths observing one node. */
export interface MetricsRedundancy {
  totalSources: number
  reportingSources: number
  healthySources: number
  failingSources: number
  pendingSources: number
  pausedSources: number
  agreement: 'single' | 'confirmed' | 'degraded' | 'conflicting' | 'unknown'
}

/** Display projection derived from every attached source observation. */
export interface NodeMetrics extends NodeMetricSample {
  observations?: NodeMetricObservation[]
  redundancy?: MetricsRedundancy
}

/** Display projection derived from every attached source observation. */
export interface LinkMetrics extends LinkMetricSample {
  observations?: LinkMetricObservation[]
}

export interface MetricsData {
  nodes: Record<string, NodeMetrics>
  links: Record<string, LinkMetrics>
  timestamp: number
  warnings?: string[]
}

export interface NodeMetricsMapping {
  hostId?: string
  hostName?: string
}

export interface LinkMetricsMapping {
  monitoredNodeId?: string
  interface?: string
  /**
   * Override for the link's bandwidth (bits per second). When set,
   * this value wins over the topology's `link.bandwidth` for both
   * stroke-width rendering and utilization calculation.
   */
  bandwidth?: number
}

/**
 * The operator-configured mapping from topology elements to monitoring-system
 * hosts / interfaces. Passed to {@link MetricsCapable.pollMetrics} and
 * {@link MetricsCapable.subscribeMetrics} by the server.
 *
 * **Key contract**: keys in `nodes` and `links` are the resolved graph's stable
 * element ids. Since the entity registry (Phase 3) the element id of a stamped
 * node or link IS its registry entity id (a ULID). Plugins MUST treat these
 * keys as opaque strings and reflect them verbatim in the corresponding
 * {@link MetricsData} records — never generate, parse, or store them.
 *
 * `links` keys are `link.id` when the link carries an explicit id in the YAML,
 * or `link-${index}` for index-only links. Both forms are stable across re-
 * resolves as long as the underlying topology definition does not change.
 */
export interface MetricsMapping {
  nodes: Record<string, NodeMetricsMapping>
  links: Record<string, LinkMetricsMapping>
}

// ============================================
// Alert Types
// ============================================

/**
 * Alert severity levels — neutral scale (CVSS-style) so plugins map their
 * native vocabularies onto a display contract instead of bending toward any
 * one upstream's terminology. Ordered ok < info < low < medium < high < critical.
 */
export type AlertSeverity = 'critical' | 'high' | 'medium' | 'low' | 'info' | 'ok'

/**
 * Alert status
 */
export type AlertStatus = 'active' | 'resolved'

/**
 * Alert from a monitoring system
 */
export interface Alert {
  /** Unique identifier */
  id: string
  /** Alert severity */
  severity: AlertSeverity
  /** Alert title/name */
  title: string
  /** Detailed description */
  description?: string
  /** Host name (for node mapping) */
  host?: string
  /** Host ID in the data source */
  hostId?: string
  /** Mapped node ID (if mapping exists) */
  nodeId?: string
  /** When the alert started (Unix timestamp in ms) */
  startTime: number
  /** When the alert was resolved (Unix timestamp in ms) */
  endTime?: number
  /** Current alert status */
  status: AlertStatus
  /** Source plugin `type` (e.g. 'zabbix', 'prometheus'). Open string so
   *  external plugins can supply their own identifier without core edits. */
  source: string
  /** When the alert was received via webhook (Unix timestamp in ms) */
  receivedAt?: number
  /** URL to the alert details in the source system */
  url?: string
  /** Labels from the source system */
  labels?: Record<string, string>
}

/**
 * Options for querying alerts
 */
export interface AlertQueryOptions {
  /** Time range in seconds (default: 3600 = 1 hour) */
  timeRange?: number
  /** Minimum severity to include */
  minSeverity?: AlertSeverity
  /** Only return active alerts */
  activeOnly?: boolean
  /** Filter by specific host IDs */
  hostIds?: string[]
}

// ============================================
// Capability Interfaces (Mixins)
// ============================================

/**
 * Plugin can provide topology: the network it discovered, in the configuration's shape (nodes
 * with their ports, links, groups), with how each node is recognized across sources beside it in
 * the observation layer.
 */
export interface TopologyCapable {
  /**
   * Fetch the current topology
   */
  fetchTopology(options?: Record<string, unknown>): Promise<SourceNetwork>

  /**
   * Watch for topology changes (optional)
   * Returns a cleanup function
   */
  watchTopology?(onChange: (source: SourceNetwork) => void): () => void
}

/**
 * Plugin can list hosts (for mapping UI)
 */
export interface HostsCapable {
  /**
   * Get all available hosts
   */
  getHosts(): Promise<Host[]>

  /**
   * Get items for a specific host
   */
  getHostItems?(hostId: string): Promise<HostItem[]>

  /**
   * Get neighbour discovery (LLDP/CDP) for a host's interfaces, so link
   * mapping can resolve which local interface faces a given peer. Optional —
   * plugins implement it only when the upstream exposes neighbour data.
   */
  getInterfaceNeighbors?(hostId: string): Promise<InterfaceNeighbor[]>

  /**
   * Search hosts by name
   */
  searchHosts?(query: string): Promise<Host[]>

  /**
   * Discover all available metrics for a host
   */
  discoverMetrics?(hostId: string): Promise<DiscoveredMetric[]>
}

/**
 * Plugin can provide metrics data
 */
export interface MetricsCapable {
  /**
   * Poll current metrics for the given element-to-host mapping.
   *
   * `mapping.nodes` is keyed by element id (opaque; equals the registry entity
   * id for stamped nodes). Return a {@link MetricsData} whose `nodes`/`links`
   * records use the same keys verbatim — the server uses them to correlate
   * metrics back to diagram elements.
   */
  pollMetrics(mapping: MetricsMapping): Promise<MetricsData>

  /**
   * Subscribe to metrics updates (optional).
   * `mapping` keys follow the same contract as {@link pollMetrics}.
   * Returns a cleanup function.
   */
  subscribeMetrics?(mapping: MetricsMapping, onUpdate: (metrics: MetricsData) => void): () => void
}

/**
 * Plugin can provide alerts
 */
export interface AlertsCapable {
  /**
   * Get alerts from the monitoring system
   */
  getAlerts(options?: AlertQueryOptions): Promise<Alert[]>
}

/**
 * One source's observation at a point in time. Returned by autoscan-type
 * plugins; consumed by the server's resolver. See
 * `apps/server/docs/design/topology-foundation-plugin-contract.md`.
 *
 * The source is `null` when status is `'failed'`. Its observation layer should
 * carry `provenance.source` stamped with the plugin instance id and (where
 * available) `identity` keys so the resolver can cluster observations across
 * sources.
 */
export interface Snapshot {
  /** Aggregate status. Retraction gating: only `'ok'` / `'partial'` /
   *  `'empty'` are treated as authoritative about presence. */
  status: 'ok' | 'partial' | 'failed' | 'empty'
  /** Human-readable message when status !== 'ok'. */
  statusMessage?: string
  /** Unix ms — when the source captured the snapshot. */
  capturedAt: number
  /** What was observed. `null` only when status === 'failed'. */
  source: SourceNetwork | null
  /** Non-fatal warnings (e.g., timeouts on individual devices). */
  warnings?: string[]
}

/**
 * Crawl-scope policy for seed-crawl autoscans. Inspired by Netdisco
 * `discover_only` / `discover_no` semantics.
 */
export interface ScopePolicy {
  /** Restrict crawl to these CIDRs. */
  includeCidrs?: string[]
  /** Skip these CIDRs even if reachable. */
  excludeCidrs?: string[]
  /** "Do not crawl past these nodes" — stops neighbor expansion. */
  boundaryNodes?: string[]
  /** Skip devices whose CDP/LLDP type matches these regex patterns. */
  noTypesPatterns?: string[]
}

/** Hints from the catalog about which discovery protocols / MIBs to try
 *  for a given identified device. v1 keeps this loose; the catalog
 *  surface will tighten in v2. */
export interface DiscoveryCapabilityHints {
  snmp?: { versions?: string[]; mibs?: string[] }
  netconf?: { yang?: string[] }
  cli?: { family?: string }
}

export interface AutoscanInput {
  /**
   * Crawl seed devices (IP or hostname).
   *
   * Seeds ADD to whatever the plugin has configured as its own scan scope;
   * they do not replace it. The two answer different questions — the config
   * says where to look for devices nobody knows about yet, while seeds are
   * devices the topology already knows and wants read. A scan restricted to
   * its seeds could never discover anything new again.
   */
  seeds: string[]
  /**
   * Scan exactly `seeds` and nothing else, ignoring the plugin's configured
   * targets. For the ad-hoc "probe these addresses" path, where widening to
   * the whole configured scope would be a surprise.
   */
  seedsOnly?: boolean
  /** Where the crawl may go. */
  scope?: ScopePolicy
  /** Optional per-device catalog hints. */
  capabilityHints?: DiscoveryCapabilityHints
  /**
   * Per-target SNMP credential override. Keyed by IP (or hostname) of
   * the target; value is the literal community string to use for that
   * one device. For IPs not in the map (or when this whole field is
   * undefined), the plugin falls back to its config-wide community.
   *
   * Server resolves these from the topology's discovery-policy
   * inheritance chain (the per-node/subgraph `community`) and passes
   * them in here, so the plugin only ever sees a flat ip→community map.
   */
  credentials?: Record<string, string>
}

/** Optional progress event stream during a long scan. */
export interface AutoscanProgress {
  phase: 'reachability' | 'identify' | 'walk' | 'finalize'
  totalCandidates: number
  processed: number
  failed: number
  messages: string[]
}

/**
 * Plugin can perform seed-crawl network discovery (SNMP/LLDP, ARP,
 * etc.). Distinct from `TopologyCapable` because autoscan has its own
 * scope/seed semantics and emits a `Snapshot` (with status + identity
 * + provenance) rather than a bare `SourceNetwork`.
 *
 * The same plugin class MAY implement both `TopologyCapable` and
 * `AutoscanCapable`. NetBox provides only `topology`; an SNMP plugin
 * provides only `autoscan`; nothing prevents a future plugin from
 * doing both.
 */
export interface AutoscanCapable {
  /** Run the scan and return a snapshot. */
  scan(input: AutoscanInput): Promise<Snapshot>
  /** Subscribe to per-phase progress events (optional). */
  subscribeProgress?(input: AutoscanInput, onProgress: (p: AutoscanProgress) => void): () => void
}

/** One device a `device-read` source is asked to read, with the credential that reads it. */
export interface DeviceReadTarget {
  /** The address the device is read at. */
  address: string
  /** The credential the host holds for the device: its method (e.g. `snmp`) and parameters. */
  credential: { method: string; params: Readonly<Record<string, string>> }
}

/** How one target's read went. */
export interface DeviceReadOutcome {
  address: string
  /**
   * `ok`: the device and its neighbours were read, so what it says of its links is whole.
   * `partial`: the device answered but its neighbours could not be read.
   * `failed`: nothing was read; this says nothing of whether the device is there.
   */
  status: 'ok' | 'partial' | 'failed'
  error?: string
}

/** What a `device-read` source returns: a snapshot of the devices read, and each target's outcome. */
export interface DeviceReadSnapshot extends Snapshot {
  targets: DeviceReadOutcome[]
}

/**
 * Plugin reads devices the host hands it, rather than reaching out from its own configuration:
 * the host decides which devices to read (those in the merged topology it holds a credential
 * for) and keeps each device's credential; the plugin reads them and says how each read went.
 * Distinct from `AutoscanCapable`, which finds devices from seeds and its own scope: a device
 * read is asked for by device, and a failed read is not evidence that the device is gone.
 */
export interface DeviceReadCapable {
  readDevices(targets: readonly DeviceReadTarget[]): Promise<DeviceReadSnapshot>
}

/**
 * Plugin exposes a raw passthrough to the upstream native API. Intended for
 * **developer-time debugging** — the server routes that call this MUST gate
 * themselves on a non-production environment so credentials and arbitrary
 * upstream methods aren't surfaced to end users.
 *
 * The shape of `method` and `params` is plugin-defined (e.g. Zabbix expects
 * a JSON-RPC method name + params object; a REST plugin might interpret
 * `method` as an HTTP verb). Returning the raw upstream response unchanged
 * is intentional — the consumer is a developer who wants to see exactly
 * what the upstream system said.
 */
export interface NativeApiCapable {
  nativeApi(method: string, params: Record<string, unknown>): Promise<unknown>
}

/** A selectable candidate for a schema field declared with `optionsSource`. */
export interface ConfigOption {
  value: string
  label: string
}

/**
 * Plugin can supply dynamic candidates for a config/options field declared
 * with `optionsSource: '<key>'` (e.g. NetBox site/tag/role lists). This is the
 * generic counterpart to NetBox's bespoke `getFilterOptions` — the same
 * any-key path as `getHosts`. Candidates require a live connection: the host
 * disables the field until connection config is filled, and on failure falls
 * back to free entry (it must NOT treat "no candidates" as broken). Optional —
 * detected by `hasConfigOptions`.
 */
export interface ConfigOptionsCapable {
  getConfigOptions(key: string, currentConfig: unknown): Promise<ConfigOption[]>
}

/** Context the host supplies to `getConnectionInfo` (it knows id + origin). */
export interface ConnectionInfoContext {
  /** The data source instance id. */
  dataSourceId: string
  /** Server origin, e.g. `https://host:8080`, for building absolute URLs. */
  serverOrigin: string
}

/** A derived, display-only fact about a configured connection (not an input). */
export interface ConnectionInfoItem {
  label: string
  value: string
  /** Render a copy-to-clipboard affordance (e.g. a webhook URL). */
  copyable?: boolean
}

/**
 * Plugin can surface derived, display-only connection info that is NOT a
 * config input — e.g. Grafana's webhook URL, which is generated after the
 * source exists and depends on the server origin + data source id (so it
 * can't be a schema field). The host shows these on the detail screen. F6:
 * the URL needs `ctx`, not just `config`. Optional — detected by
 * `hasConnectionInfo`.
 */
export interface ConnectionInfoCapable {
  getConnectionInfo(config: unknown, ctx: ConnectionInfoContext): ConnectionInfoItem[]
}

// ============================================
// Type Guards
// ============================================

export function hasTopologyCapability(
  plugin: DataSourcePlugin,
): plugin is DataSourcePlugin & TopologyCapable {
  return plugin.capabilities.includes('topology')
}

export function hasHostsCapability(
  plugin: DataSourcePlugin,
): plugin is DataSourcePlugin & HostsCapable {
  return plugin.capabilities.includes('hosts')
}

export function hasMetricsCapability(
  plugin: DataSourcePlugin,
): plugin is DataSourcePlugin & MetricsCapable {
  return plugin.capabilities.includes('metrics')
}

export function hasAlertsCapability(
  plugin: DataSourcePlugin,
): plugin is DataSourcePlugin & AlertsCapable {
  return plugin.capabilities.includes('alerts')
}

export function hasAutoscanCapability(
  plugin: DataSourcePlugin,
): plugin is DataSourcePlugin & AutoscanCapable {
  return plugin.capabilities.includes('autoscan')
}

export function hasDeviceReadCapability(
  plugin: DataSourcePlugin,
): plugin is DataSourcePlugin & DeviceReadCapable {
  return plugin.capabilities.includes('device-read')
}

/**
 * Duck-type check: does this plugin expose a native-API passthrough?
 * Intentionally not bound to a `DataSourceCapability` literal — this is a
 * developer-only escape hatch, not a product feature, so it stays off the
 * advertised capability list.
 */
export function hasNativeApi(
  plugin: DataSourcePlugin,
): plugin is DataSourcePlugin & NativeApiCapable {
  return typeof (plugin as Partial<NativeApiCapable>).nativeApi === 'function'
}

/** Duck-type: can this plugin supply dynamic candidates for `optionsSource` fields? */
export function hasConfigOptions(
  plugin: DataSourcePlugin,
): plugin is DataSourcePlugin & ConfigOptionsCapable {
  return typeof (plugin as Partial<ConfigOptionsCapable>).getConfigOptions === 'function'
}

/** Duck-type: does this plugin expose derived, display-only connection info? */
export function hasConnectionInfo(
  plugin: DataSourcePlugin,
): plugin is DataSourcePlugin & ConnectionInfoCapable {
  return typeof (plugin as Partial<ConnectionInfoCapable>).getConnectionInfo === 'function'
}

/**
 * Required instance method for each KNOWN capability. Unknown (open)
 * capabilities are intentionally absent — the host can't know their contract,
 * so it can't verify or dispatch them.
 */
export const CAPABILITY_METHOD: Record<KnownDataSourceCapability, string> = {
  topology: 'fetchTopology',
  hosts: 'getHosts',
  metrics: 'pollMetrics',
  alerts: 'getAlerts',
  autoscan: 'scan',
  'device-read': 'readDevices',
}

/**
 * Declared capabilities whose required method is missing on a constructed
 * instance, formatted `"cap → method()"`. Empty array = compliant. Unknown
 * (open) capabilities are skipped. The registry calls this once at first
 * instantiate (decision 7) to catch a plugin that advertises a capability it
 * doesn't actually implement (C6).
 */
export function missingCapabilityMethods(plugin: DataSourcePlugin): string[] {
  const missing: string[] = []
  const asRecord = plugin as unknown as Record<string, unknown>
  for (const cap of plugin.capabilities) {
    const method = CAPABILITY_METHOD[cap as KnownDataSourceCapability]
    if (!method) continue
    if (typeof asRecord[method] !== 'function') missing.push(`${cap} → ${method}()`)
  }
  return missing
}

// ============================================
// Plugin Registry Types
// ============================================

/**
 * Factory function to create plugin instances
 */
export type PluginFactory = (config: unknown) => DataSourcePlugin

/**
 * Self-description of a plugin — the single contract bundled and external
 * plugins both provide. Bundled plugins pass this to `registerDescriptor`;
 * the external loader builds it from `plugin.json`. The host renders forms and
 * validates config purely from `configSchema` / `optionsSchema`, so no
 * per-plugin branch is needed (this closes the bundled-vs-external asymmetry
 * where only external plugins carried a configSchema).
 */
export interface PluginDescriptor {
  type: string
  displayName: string
  capabilities: readonly DataSourceCapability[]
  version?: string
  description?: string
  /** Connection config schema; the host renders the form and validates from it. */
  configSchema?: PluginConfigSchema
  /** Per-use options schema (e.g. topology groupBy/filters), rendered on the Sources page. */
  optionsSchema?: PluginConfigSchema
  /**
   * Declares this plugin ingests webhooks; the host then shows the generic
   * `/api/webhooks/:type/:id` URL via `getConnectionInfo`. Consumed in Phase 5 (F6).
   */
  webhook?: boolean
  /**
   * INERT today (decision 5 / §3.10): recorded and displayable, never enforced.
   * Reserved for a future (b) untrusted-author model with sandboxing — kept so
   * authors can start declaring it, not because anything reads it yet.
   */
  apiVersion?: string
  permissions?: string[]
}

/**
 * Plugin registration info: a descriptor plus its factory. Keeps the flat
 * `type` / `displayName` / `capabilities` fields (existing readers rely on
 * them) and adds the descriptor's schema fields.
 */
export interface PluginRegistration extends PluginDescriptor {
  factory: PluginFactory
}

/**
 * Plugin registry interface that plugins register against.
 */
export interface PluginRegistryInterface {
  /** Register from a full self-description (preferred — carries config/options schema). */
  registerDescriptor(descriptor: PluginDescriptor, factory: PluginFactory): void
  /**
   * Back-compat 4-arg form (no schema). Delegates to `registerDescriptor`.
   * Retained so existing external plugins keep working without edits.
   */
  register(
    type: string,
    displayName: string,
    capabilities: readonly DataSourceCapability[],
    factory: PluginFactory,
  ): void
}

// ============================================
// Plugin Manifest (plugin.json)
// ============================================

/**
 * JSON Schema property definition for configSchema
 */
export interface PluginConfigProperty {
  type: 'string' | 'number' | 'boolean' | 'object' | 'array'
  title?: string
  description?: string
  /** String formatting hint (masked password / URL / email). */
  format?: 'password' | 'uri' | 'email'
  /**
   * Marks this field as a secret (API token, password, webhook secret). The
   * host renders it masked with a reveal (show/hide) toggle and suppresses
   * password-manager autofill. `format: 'password'` is treated as `secret`
   * for back-compat, but new schemas should set `secret: true` directly.
   */
  secret?: boolean
  /** Placeholder shown in an empty input. */
  placeholder?: string
  default?: unknown

  // --- choices ---------------------------------------------------------
  /** Enumerated values WITH display labels. Prefer this over `enum`. */
  oneOf?: { const: string | number; title: string }[]
  /** Enumerated values (no labels). Kept for back-compat; new schemas use `oneOf`. */
  enum?: (string | number)[]

  // --- number ----------------------------------------------------------
  minimum?: number
  maximum?: number
  /** Step for numeric inputs. */
  step?: number

  // --- array<string> ---------------------------------------------------
  /** Item schema for `type:'array'` (string items only, for now). */
  items?: { type: 'string' }
  /** Key passed to `getConfigOptions(key, config)` to fetch dynamic candidates. */
  optionsSource?: string
  /** Allow hand-typed values not in the candidate list (fallback when candidates fail/empty). */
  freeSolo?: boolean
  /**
   * Marks this options field as a TOPOLOGY SCOPE dimension. A `type:'array'` field
   * so marked is surfaced in the topology's Scope editor (reusing this same schema
   * + `optionsSource` picker), and each of its values maps to a topology
   * `MembershipCriterion` `{ attr:'metadata', key, value }` of the given kind. So a
   * plugin's "what to pull" filter (e.g. Zabbix `hostGroups`) becomes the common,
   * topology-level scope without per-plugin UI code. The node must carry the same
   * `metadata[key]` for resolve to match (e.g. Zabbix emits `metadata.hostGroups`).
   */
  scope?: { kind: 'include' | 'exclude'; key: string }

  // --- object (nested) -------------------------------------------------
  /** Child properties for `type:'object'`. */
  properties?: Record<string, PluginConfigProperty>
  /** Required child keys for `type:'object'`. */
  required?: string[]

  // --- conditionals ----------------------------------------------------
  /** Render this field only when a sibling field equals a value. */
  visibleWhen?: { field: string; equals: string | number | boolean }
  /** Require this field only when a sibling field equals a value (in addition to top-level `required`). */
  requiredWhen?: { field: string; equals: string | number | boolean }

  // --- advisory / display ----------------------------------------------
  /** Warning shown by the field (e.g. "account must NOT have MFA enabled"). */
  warning?: string
  /** Help/hint text. */
  help?: string
  /** Link to relevant documentation. */
  docUrl?: string
  /** Supplied by the host at construction, not the user — exclude from forms. */
  serverSupplied?: boolean
}

/**
 * JSON-schema-ish object descriptor, reused for plugin `configSchema`
 * (connection config) and per-use `optionsSchema` (e.g. topology groupBy/filters).
 */
export interface PluginConfigSchema {
  type: 'object'
  required?: string[]
  properties: Record<string, PluginConfigProperty>
}

/**
 * Plugin manifest (plugin.json)
 */
export interface PluginManifest {
  /** Unique plugin identifier */
  id: string
  /** Human-readable name */
  name: string
  /** Plugin version */
  version: string
  /** Description */
  description?: string
  /** Plugin capabilities */
  capabilities: DataSourceCapability[]
  /** Entry point file (default: index.js) */
  entry?: string
  /** JSON Schema for plugin configuration */
  configSchema?: PluginConfigSchema
  /** Per-use options schema (e.g. topology groupBy/filters). */
  optionsSchema?: PluginConfigSchema
}

// ============================================
// Helper Functions
// ============================================

/**
 * Add HTTP warning to connection result if URL uses insecure HTTP
 */
export function addHttpWarning(url: string, result: ConnectionResult): ConnectionResult {
  if (url.startsWith('http://')) {
    result.warnings = [...(result.warnings || []), 'Using insecure HTTP connection']
  }
  return result
}
