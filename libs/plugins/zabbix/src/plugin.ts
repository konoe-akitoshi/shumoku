/**
 * Zabbix Data Source Plugin
 *
 * Provides metrics, hosts, and alerts capabilities.
 */

import type { Identity } from '@shumoku/plugin-sdk'
import {
  type Alert,
  type AlertQueryOptions,
  type AlertSeverity,
  type AlertsCapable,
  addHttpWarning,
  buildIdentity,
  type ConfigOption,
  type ConfigOptionsCapable,
  type ConnectionResult,
  type DataSourceCapability,
  type DataSourcePlugin,
  type DiscoveredMetric,
  type Host,
  type HostItem,
  type HostsCapable,
  type InterfaceNeighbor,
  type LinkMetrics,
  type LinkMetricsMapping,
  mapWithConcurrency,
  type MetricsCapable,
  type MetricsData,
  type MetricsMapping,
  type MetricsStatus,
  type MonitoringHealth,
  type NodeMetrics,
  type OriginNetwork,
  type TopologyCapable,
} from '@shumoku/plugin-sdk'
import { createHttpClient, type HttpClient } from '@shumoku/plugin-sdk/http'
import { interfaceOfItemName, keyBracket, withoutAlias } from './interface-name.js'
import { convertZabbixToOriginNetworks } from './topology.js'
import type {
  ZabbixHost,
  ZabbixItem,
  ZabbixLldpNeighbor,
  ZabbixPluginConfig,
  ZabbixTopologyOptions,
} from './types.js'

/** Max in-flight Zabbix API calls during a metrics poll (was fully sequential). */
const POLL_CONCURRENCY = 8

/** Host ids per `item.get` when fetching LLDP items (bounds payload + round-trips). */
const LLDP_HOST_BATCH = 50

/**
 * Per-request timeout. The shared HttpClient defaults to 10s, but Zabbix
 * frontends behind a reverse proxy (or polling a large host) can take longer,
 * and the pre-HttpClient code had no timeout at all — 10s was a regression.
 *
 * 120s: since topology scope moved post-merge, an unscoped sync legitimately
 * pulls the WHOLE instance (a 1.5k-host lab `host.get` with interfaces /
 * inventory / tags sits right at the old 30s line and flapped). Sync runs as
 * a background job now, so a long budget no longer holds a request hostage.
 */
const REQUEST_TIMEOUT_MS = 120_000

/** Subset of item fields used by the health classifier. */
interface HealthItem {
  itemid: string
  key_: string
  lastclock: string
  lastvalue: string
}

/** Subset of host fields used by the health classifier. */
interface HostMeta {
  hostid: string
  maintenance_status?: string
  interfaces?: Array<{ available: string; error?: string }>
}

export class ZabbixPlugin
  implements
    DataSourcePlugin,
    MetricsCapable,
    HostsCapable,
    AlertsCapable,
    TopologyCapable,
    ConfigOptionsCapable
{
  readonly type = 'zabbix'
  readonly displayName = 'Zabbix'
  readonly capabilities: readonly DataSourceCapability[] = [
    'metrics',
    'hosts',
    'alerts',
    'topology',
  ]

  private config: ZabbixPluginConfig | null = null
  private requestId = 0
  /** Shared SDK client: timeout, Node-compatible insecure TLS, no credential logging. */
  private http: HttpClient | null = null

  /**
   * Per-instance link-resolution cache: `hostId|interface` → traffic item ids.
   * Interface→itemid is stable between polls, so caching it turns the
   * steady-state link poll into a single value `item.get` — the expensive
   * per-link resolution search only runs on a cache MISS. Positive hits only:
   * an interface we couldn't resolve stays uncached so it retries next cycle.
   * Cleared on (re)initialize since a new config may point at a different Zabbix.
   */
  private readonly itemIdCache = new Map<string, { in?: string; out?: string }>()

  initialize(config: unknown): void {
    this.config = config as ZabbixPluginConfig
    this.itemIdCache.clear() // a new config may target a different Zabbix
    // Zabbix auth is per-method (apiinfo.version etc. must be unauthenticated),
    // so the client carries no global auth — the Bearer header is set per request.
    this.http = createHttpClient({
      baseUrl: this.config.url,
      insecure: this.config.insecure ?? false,
      timeoutMs: REQUEST_TIMEOUT_MS,
      defaultHeaders: { 'Content-Type': 'application/json-rpc' },
    })
  }

  dispose(): void {
    this.config = null
    this.http = null
    this.itemIdCache.clear()
  }

  // ============================================
  // Base Plugin Methods
  // ============================================

  async testConnection(): Promise<ConnectionResult> {
    if (!this.config) {
      return { success: false, message: 'Plugin not initialized' }
    }

    try {
      // Health probes must fail fast — don't inherit the long data-fetch budget.
      const version = await this.apiRequest<string>('apiinfo.version', {}, { timeoutMs: 10_000 })
      return addHttpWarning(this.config.url, {
        success: true,
        message: `Connected to Zabbix ${version}`,
        version,
      })
    } catch (err) {
      return {
        success: false,
        message: err instanceof Error ? err.message : 'Connection failed',
      }
    }
  }

  // ============================================
  // MetricsCapable Implementation
  // ============================================

  async pollMetrics(mapping: MetricsMapping): Promise<MetricsData> {
    const metrics: MetricsData = {
      nodes: {},
      links: {},
      timestamp: Date.now(),
    }

    // Poll node metrics. Unmapped nodes get no entry — "no data" = unmapped.
    //
    // We also stay silent on host ids Zabbix doesn't know — in a
    // multi-source setup another plugin (Aruba, Prometheus, …) may be
    // the actual owner, and emitting a fake `pending` here would
    // clobber its real result during merge in the server.
    const nodeResults = await mapWithConcurrency(
      Object.entries(mapping.nodes || {}),
      POLL_CONCURRENCY,
      async ([nodeId, nodeMapping]) => {
        if (!nodeMapping.hostId) return null
        try {
          const node = await this.evaluateHostHealth(nodeMapping.hostId)
          return node ? ([nodeId, node] as const) : null
          // Transport / auth failure — let the absence speak. Future work:
          // emit `{ monitoring: 'failing' }` once we can tell a transport
          // error apart from "host not in this Zabbix".
        } catch {
          return null
        }
      },
    )
    for (const result of nodeResults) {
      if (result) metrics.nodes[result[0]] = result[1]
    }

    // Poll link metrics. Same silence rule as nodes — emit nothing when the
    // link doesn't resolve to a Zabbix-owned interface, so another metrics
    // source can fill it. Batched + itemid-cached; see pollLinkMetrics.
    metrics.links = await this.pollLinkMetrics(mapping)

    return metrics
  }

  /**
   * Poll every link's utilization with a fixed, cache-amortized number of API
   * calls instead of the old two-round-trips-per-link (resolve + values).
   *
   * Per cycle:
   *  1. Resolve each link's traffic item ids — cache hits cost nothing; the
   *     misses are resolved together in host-id-batched `item.get` searches.
   *  2. Fetch the current value of every needed item id in one `item.get`
   *     (chunked only past ITEM_VALUE_BATCH), keyed by itemid.
   *  3. Distribute values per link (freshness + utilization math unchanged).
   *  4. Self-heal: evict any cached item id the value fetch no longer returns
   *     so a deleted/disabled item re-resolves next cycle.
   *
   * A transport failure degrades to silence (like the old per-link catch)
   * rather than throwing, so node metrics from this same poll still survive.
   */
  private async pollLinkMetrics(mapping: MetricsMapping): Promise<Record<string, LinkMetrics>> {
    const out: Record<string, LinkMetrics> = {}
    const linkEntries = Object.entries(mapping.links || {})
    if (linkEntries.length === 0) return out

    const { perLink, usedCacheKeys } = await this.resolveLinkItemIds(linkEntries, mapping)

    // One value fetch for the union of every link's item ids (was one per link).
    const allItemIds = new Set<string>()
    for (const ids of perLink.values()) {
      if (ids.in) allItemIds.add(ids.in)
      if (ids.out) allItemIds.add(ids.out)
    }
    let itemsById: Map<string, ZabbixItem>
    try {
      itemsById = await this.fetchItemsByIdMap([...allItemIds])
    } catch {
      // Value fetch failed — stay silent for every link (let absence speak),
      // same as the old per-link catch. Retry next cycle.
      return out
    }

    // Self-heal: a cached id the server didn't return is stale (item deleted /
    // disabled) — drop it so the next cycle re-resolves. Only touches
    // cache-derived ids, never ids stored directly on the mapping.
    for (const key of usedCacheKeys) {
      const ids = this.itemIdCache.get(key)
      if (!ids) continue
      if ((ids.in && !itemsById.has(ids.in)) || (ids.out && !itemsById.has(ids.out))) {
        this.itemIdCache.delete(key)
      }
    }

    const nowSec = Math.floor(Date.now() / 1000)
    for (const [linkId, ids] of perLink) {
      const linkMapping = mapping.links[linkId]
      if (!linkMapping) continue
      const inItem = ids.in ? itemsById.get(ids.in) : undefined
      const outItem = ids.out ? itemsById.get(ids.out) : undefined

      // Drop stale items — when a host goes unreachable Zabbix keeps the last
      // polled value indefinitely; without this we'd paint a dead link's bar
      // from values minutes/hours old.
      let inBps = 0
      let outBps = 0
      let anyFresh = false
      if (inItem && ZabbixPlugin.isFreshClock(inItem.lastclock, nowSec)) {
        anyFresh = true
        inBps = Number.parseFloat(inItem.lastvalue) || 0
      }
      if (outItem && ZabbixPlugin.isFreshClock(outItem.lastclock, nowSec)) {
        anyFresh = true
        outBps = Number.parseFloat(outItem.lastvalue) || 0
      }

      // Stale data on a link Zabbix *does* own (items resolved) — emit an
      // explicit `unknown` so the renderer drops the weathermap flow rather
      // than animating hours-old values. Not the silence rule: a link is owned
      // by exactly one source, so this can't clobber another source.
      if (!anyFresh) {
        out[linkId] = { status: 'unknown' }
        continue
      }

      const capacity = linkMapping.bandwidth || 1_000_000_000
      const inUtil = (inBps / capacity) * 100
      const outUtil = (outBps / capacity) * 100
      const maxUtil = Math.max(inUtil, outUtil)
      out[linkId] = {
        status: maxUtil > 0 ? 'up' : 'unknown',
        utilization: Math.ceil(maxUtil),
        inUtilization: Math.ceil(inUtil),
        outUtilization: Math.ceil(outUtil),
        inBps,
        outBps,
      }
    }

    return out
  }

  /**
   * Resolve each link's `{in,out}` traffic item ids, preferring cheapest:
   *  1. The per-instance resolution cache (`hostId|interface`) — a hit avoids
   *     any API call.
   *  2. A single bulk `item.get` search across every host with an unresolved
   *     interface, matched locally by the same key/name logic as
   *     `getInterfaceItems`. Positive hits are cached; misses retry next cycle.
   *
   * Returns the resolved ids per link plus the cache keys touched this cycle
   * (so the caller can self-heal stale ids after the value fetch).
   */
  private async resolveLinkItemIds(
    linkEntries: Array<[string, LinkMetricsMapping]>,
    mapping: MetricsMapping,
  ): Promise<{
    perLink: Map<string, { in?: string; out?: string }>
    usedCacheKeys: Set<string>
  }> {
    const perLink = new Map<string, { in?: string; out?: string }>()
    const usedCacheKeys = new Set<string>()
    // hostId → interfaces still needing a bulk resolve (deduped across links).
    const missHostIds = new Set<string>()
    // linkId → the (hostId, interface) it's waiting on, to copy ids back post-fetch.
    const pending = new Map<string, { hostId: string; interface: string }>()

    for (const [linkId, base] of linkEntries) {
      const linkMapping = base
      if (!linkMapping.monitoredNodeId || !linkMapping.interface) continue
      const hostId = mapping.nodes[linkMapping.monitoredNodeId]?.hostId
      if (!hostId) continue

      const cacheKey = `${hostId}|${linkMapping.interface}`
      // (1) Cache hit — no API call.
      const cached = this.itemIdCache.get(cacheKey)
      if (cached) {
        perLink.set(linkId, { ...cached })
        usedCacheKeys.add(cacheKey)
        continue
      }
      // (2) Defer to the bulk resolve below.
      pending.set(linkId, { hostId, interface: linkMapping.interface })
      missHostIds.add(hostId)
    }

    if (missHostIds.size > 0) {
      let found: Map<string, { in?: string; out?: string }>
      try {
        found = await this.bulkResolveTrafficItems([...missHostIds])
      } catch {
        // Resolution round failed — cache hits (already in perLink) still poll;
        // the unresolved links stay silent and retry next cycle.
        return { perLink, usedCacheKeys }
      }
      // Cache every positive hit we saw (each has an in and/or out id).
      for (const [key, ids] of found) this.itemIdCache.set(key, ids)
      // Copy resolved ids onto the links that were waiting; an interface that
      // wasn't found stays absent (a miss) and simply retries next cycle.
      for (const [linkId, need] of pending) {
        const key = `${need.hostId}|${need.interface}`
        const ids = this.itemIdCache.get(key)
        if (!ids) continue
        perLink.set(linkId, { ...ids })
        usedCacheKeys.add(key)
      }
    }

    return { perLink, usedCacheKeys }
  }

  /**
   * Resolve traffic item ids for every interface on the given hosts in as few
   * `item.get` calls as possible (host-id batches of LLDP_HOST_BATCH). Shares
   * `trafficDirection` + `interfaceNameOf` with `getInterfaceItems` so the
   * single-link and bulk paths match interfaces identically.
   */
  private async bulkResolveTrafficItems(
    hostIds: string[],
  ): Promise<Map<string, { in?: string; out?: string }>> {
    const out = new Map<string, { in?: string; out?: string }>()
    if (hostIds.length === 0) return out

    const batches = ZabbixPlugin.chunk(hostIds, LLDP_HOST_BATCH)
    const itemArrays = await mapWithConcurrency(batches, POLL_CONCURRENCY, (batch) =>
      this.apiRequest<ZabbixItem[]>('item.get', {
        output: ['itemid', 'hostid', 'name', 'key_', 'lastvalue'],
        hostids: batch,
        search: { key_: ZabbixPlugin.TRAFFIC_KEY_SEARCH },
        searchByAny: true,
        filter: { status: '0', state: '0' },
      }),
    )

    for (const items of itemArrays) {
      for (const item of items) {
        const direction = ZabbixPlugin.trafficDirection(item.key_)
        if (!direction) continue // search is substring — drop incidental hits
        const ifName = ZabbixPlugin.interfaceNameOf(item.key_, item.name)
        if (!ifName) continue
        const key = `${item.hostid}|${ifName}`
        const entry = out.get(key) ?? {}
        entry[direction] = item.itemid
        out.set(key, entry)
      }
    }
    return out
  }

  /**
   * Current value of many item ids in as few `item.get` calls as possible
   * (one when ≤ ITEM_VALUE_BATCH), returned itemid → item for O(1) lookup.
   */
  private async fetchItemsByIdMap(itemIds: string[]): Promise<Map<string, ZabbixItem>> {
    const byId = new Map<string, ZabbixItem>()
    if (itemIds.length === 0) return byId
    const batches = ZabbixPlugin.chunk(itemIds, ZabbixPlugin.ITEM_VALUE_BATCH)
    const arrays = await mapWithConcurrency(batches, POLL_CONCURRENCY, (batch) =>
      this.getItemsByIds(batch),
    )
    for (const items of arrays) {
      for (const item of items) byId.set(item.itemid, item)
    }
    return byId
  }

  // ============================================
  // NativeApiCapable (dev-only debug surface)
  // ============================================

  /**
   * Raw passthrough to Zabbix's JSON-RPC. Plugin author exposes this so
   * developers can call arbitrary methods (`item.get`, `host.get`,
   * `trigger.get`, …) with arbitrary params from the dev-mode
   * `/api/datasources/:id/_native` endpoint without needing a code
   * deploy each time the question changes shape during an investigation.
   */
  async nativeApi(method: string, params: Record<string, unknown>): Promise<unknown> {
    return this.apiRequest<unknown>(method, params)
  }

  // ============================================
  // HostsCapable Implementation
  // ============================================

  async getHosts(): Promise<Host[]> {
    const zabbixHosts = await this.apiRequest<ZabbixHost[]>('host.get', {
      output: ['hostid', 'host', 'name', 'status'],
      selectInterfaces: ['ip', 'dns', 'main', 'type', 'useip'],
    })

    return zabbixHosts.map((h) => {
      const mgmtIp = ZabbixPlugin.pickMgmtIp(h.interfaces)
      // Translate Zabbix's vocabulary into core's neutral identity at the
      // plugin boundary: the management interface IP is the strong key,
      // the technical host name doubles as a weak sysName fallback.
      const identity: Identity = {}
      if (mgmtIp) identity.mgmtIp = mgmtIp
      if (h.host) identity.sysName = h.host

      return {
        id: h.hostid,
        name: h.host,
        displayName: h.name,
        status: h.status === '0' ? 'up' : 'down',
        ...(mgmtIp ? { ip: mgmtIp } : {}),
        ...(Object.keys(identity).length > 0 ? { identity } : {}),
      }
    })
  }

  /**
   * Pick the management IP from a host's Zabbix interfaces: the default
   * (`main === '1'`) interface's IP wins, otherwise the first interface that
   * carries an IP. Interfaces configured to connect by DNS (no IP) are skipped.
   */
  private static pickMgmtIp(interfaces?: ZabbixHost['interfaces']): string | undefined {
    if (!interfaces || interfaces.length === 0) return undefined
    const withIp = interfaces.filter((i) => i.ip && i.ip.trim() !== '')
    if (withIp.length === 0) return undefined
    const main = withIp.find((i) => i.main === '1')
    return (main ?? withIp[0])?.ip
  }

  /**
   * Item-key prefixes that carry per-interface traffic counters, paired with
   * the direction they represent. Covers Zabbix Agent (`net.if.in/out`) and the
   * standard SNMP templates network gear actually uses — `ifHCInOctets` /
   * `ifHCOutOctets` (64-bit) and `ifInOctets` / `ifOutOctets` (32-bit). Without
   * the SNMP keys, interface lookup returns nothing for SNMP-monitored
   * switches/routers and link mapping can never resolve.
   */
  private static readonly TRAFFIC_KEY_DIRECTIONS: ReadonlyArray<readonly [string, 'in' | 'out']> = [
    ['net.if.in', 'in'],
    ['net.if.out', 'out'],
    ['ifHCInOctets', 'in'],
    ['ifHCOutOctets', 'out'],
    ['ifInOctets', 'in'],
    ['ifOutOctets', 'out'],
  ]

  /** Substrings passed to `item.get` search to pull every traffic item. */
  private static readonly TRAFFIC_KEY_SEARCH = ZabbixPlugin.TRAFFIC_KEY_DIRECTIONS.map(([k]) => k)

  /** Traffic direction a counter key represents, or null if it isn't one. */
  private static trafficDirection(key: string): 'in' | 'out' | null {
    for (const [prefix, dir] of ZabbixPlugin.TRAFFIC_KEY_DIRECTIONS) {
      if (key.startsWith(prefix)) return dir
    }
    return null
  }

  /**
   * Resolve the interface a traffic item belongs to. Agent and some SNMP
   * templates put the interface name in the key bracket
   * (`net.if.in[eth0]`, `ifHCInOctets[GigabitEthernet1/0/1]`), sometimes with a
   * trailing " (alias)" — strip that. Zabbix's own SNMP interface templates key
   * the item by the counter and the interface's index
   * (`net.if.in[ifHCInOctets.10]`): the bracket names no interface, and the name
   * is only in the item's name (`Interface Ethernet10(alias): Bits received`).
   * So a bracket that is a counter and an index, or no bracket, reads the name.
   */
  private static interfaceNameOf(key: string, name: string): string {
    const bracket = keyBracket(key)
    if (bracket && !ZabbixPlugin.INDEXED_COUNTER.test(bracket)) {
      return withoutAlias(bracket)
    }
    return interfaceOfItemName(name)
  }

  /** An SNMP counter and an interface index, such as `ifHCInOctets.10`: no interface name. */
  private static readonly INDEXED_COUNTER = /^[A-Za-z]+(?:\.\d+)+$/

  async getHostItems(hostId: string): Promise<HostItem[]> {
    // Fetch only network interface traffic items (net.if.in / net.if.out)
    const items = await this.apiRequest<ZabbixItem[]>('item.get', {
      output: ['itemid', 'hostid', 'name', 'key_', 'lastvalue', 'units'],
      hostids: [hostId],
      search: { key_: ZabbixPlugin.TRAFFIC_KEY_SEARCH },
      searchByAny: true,
      filter: { status: '0', state: '0' },
    })

    return items.flatMap((item) => {
      const direction = ZabbixPlugin.trafficDirection(item.key_)
      if (!direction) return [] // search is a substring match — drop incidental hits
      const interfaceName = ZabbixPlugin.interfaceNameOf(item.key_, item.name)
      const unit = (item as ZabbixItem & { units?: string }).units
      const interfaceIdentity = interfaceName ? buildIdentity({ ifName: interfaceName }) : undefined
      return [
        {
          id: item.itemid,
          hostId: item.hostid,
          name: item.name,
          key: item.key_,
          lastValue: item.lastvalue,
          ...(unit !== undefined ? { unit } : {}),
          interfaceName,
          // Durable interface key for link-metric binding (Zabbix LLDP exposes
          // only ifName — no ifIndex/mac through the API).
          ...(interfaceIdentity ? { interfaceIdentity } : {}),
          direction,
        } satisfies HostItem,
      ]
    })
  }

  /**
   * Neighbour discovery for a host's interfaces, from Zabbix's LLDP items
   * (reuses the same `lldp.rem.*` parse as topology import). Lets link mapping
   * resolve the local interface facing a peer without interface-name fuzzing.
   */
  async getInterfaceNeighbors(hostId: string): Promise<InterfaceNeighbor[]> {
    const { neighborsByHostId } = await this.fetchLldpData([hostId])
    return (neighborsByHostId.get(hostId) ?? []).map((n) => {
      const localInterfaceIdentity = n.localIf ? buildIdentity({ ifName: n.localIf }) : undefined
      return {
        localInterface: n.localIf,
        ...(localInterfaceIdentity ? { localInterfaceIdentity } : {}),
        ...(n.remSysname ? { remoteSysName: n.remSysname } : {}),
        ...(n.remChassisId ? { remoteChassisId: n.remChassisId } : {}),
        ...(n.remPortId ? { remotePortId: n.remPortId } : {}),
      }
    })
  }

  async searchHosts(query: string): Promise<Host[]> {
    const zabbixHosts = await this.apiRequest<ZabbixHost[]>('host.get', {
      output: ['hostid', 'host', 'name', 'status'],
      search: { host: query, name: query },
      searchByAny: true,
    })

    return zabbixHosts.map((h) => ({
      id: h.hostid,
      name: h.host,
      displayName: h.name,
      status: h.status === '0' ? 'up' : 'down',
    }))
  }

  async discoverMetrics(hostId: string): Promise<DiscoveredMetric[]> {
    interface ZabbixDiscoverItem {
      itemid: string
      name: string
      key_: string
      lastvalue: string
      units: string
      value_type: string
      state: string
      status: string
      description: string
      tags?: Array<{ tag: string; value: string }>
    }

    const items = await this.apiRequest<ZabbixDiscoverItem[]>('item.get', {
      output: [
        'itemid',
        'name',
        'key_',
        'lastvalue',
        'units',
        'value_type',
        'state',
        'status',
        'description',
      ],
      selectTags: ['tag', 'value'],
      hostids: [hostId],
      filter: {
        status: '0', // ITEM_STATUS_ACTIVE (enabled)
        state: '0', // ITEM_STATE_NORMAL (active, not "not supported")
      },
      sortfield: 'name',
    })

    return items.map((item) => {
      const labels: Record<string, string> = {
        itemid: item.itemid,
        key: item.key_,
      }
      if (item.units) {
        labels['units'] = item.units
      }
      if (item.tags) {
        for (const tag of item.tags) {
          labels[`tag:${tag.tag}`] = tag.value
        }
      }

      // Surface Zabbix's value_type as a label so callers that care
      // (e.g. for filtering non-numeric items out of charts) still see it
      // without core having to bless a "metric type" vocabulary.
      const ZABBIX_VALUE_TYPE: Record<string, string> = {
        '0': 'numeric_float',
        '1': 'character',
        '2': 'log',
        '3': 'numeric_unsigned',
        '4': 'text',
      }
      labels['__value_type'] = ZABBIX_VALUE_TYPE[item.value_type] || 'unknown'

      return {
        name: item.name,
        labels,
        value: Number.parseFloat(item.lastvalue) || 0,
        ...(item.description ? { help: item.description } : {}),
      }
    })
  }

  // ============================================
  // AlertsCapable Implementation
  // ============================================

  /**
   * Every problem still open, however long ago it started, and with `activeOnly` off also the
   * problems that started within `timeRange` and have since resolved. The time window must not
   * apply to the open ones: a problem that started two hours ago and is still down is the one a
   * dashboard most needs to keep showing.
   */
  async getAlerts(options?: AlertQueryOptions): Promise<Alert[]> {
    // Zabbix severity mapping (Zabbix uses 0-5, we need to filter and map)
    const severityFilter = this.getSeverityFilter(options?.minSeverity)

    const timeFrom = Math.floor((Date.now() - (options?.timeRange || 3600) * 1000) / 1000)

    interface ZabbixEvent {
      eventid: string
      objectid: string
      name: string
      severity: string
      clock: string
      /** '1' = problem, '0' = recovery */
      value: string
      /**
       * Recovery event id. '0' means the problem has *not* recovered yet
       * (still active); any other id means a recovery event closed it.
       */
      r_eventid?: string
      hosts?: Array<{ hostid: string; host: string; name: string }>
    }

    const scope: Record<string, unknown> = {
      source: 0, // EVENT_SOURCE_TRIGGERS
      object: 0, // EVENT_OBJECT_TRIGGER
    }
    if (severityFilter.length > 0) scope['severities'] = severityFilter
    if (options?.hostIds && options.hostIds.length > 0) scope['hostids'] = options.hostIds

    // The events are read with event.get rather than problem.get: event.get has been stable across
    // Zabbix 3.x–7.x and continues to accept selectHosts, while problem.get dropped selectHosts in
    // 7.0. problem.get only says which problems are open (`recent: false`: not the recently
    // resolved ones), by event id.
    const eventFields = {
      output: ['eventid', 'objectid', 'name', 'severity', 'clock', 'value', 'r_eventid'],
      selectHosts: ['hostid', 'host', 'name'],
    }
    const open = await this.apiRequest<{ eventid: string }[]>('problem.get', {
      ...scope,
      output: ['eventid'],
      recent: false,
    })
    const openIds = new Set(open.map((p) => p.eventid))
    const events =
      openIds.size > 0
        ? await this.apiRequest<ZabbixEvent[]>('event.get', {
            ...eventFields,
            eventids: [...openIds],
          })
        : []

    if (!options?.activeOnly) {
      // The problems that started within the window, open or since resolved; only problem events
      // (value=1), so a resolved problem shows once and its recovery event does not show beside it.
      const recent = await this.apiRequest<ZabbixEvent[]>('event.get', {
        ...scope,
        ...eventFields,
        time_from: timeFrom,
        filter: { value: 1 },
      })
      for (const e of recent) if (!openIds.has(e.eventid)) events.push(e)
    }

    const visible = events.sort((a, b) => Number(b.clock) - Number(a.clock))

    return visible.map((e) => {
      const host = e.hosts?.[0]?.host
      const hostId = e.hosts?.[0]?.hostid
      return {
        id: e.eventid,
        severity: this.mapZabbixSeverity(e.severity),
        title: e.name,
        ...(host !== undefined ? { host } : {}),
        ...(hostId !== undefined ? { hostId } : {}),
        startTime: Number.parseInt(e.clock, 10) * 1000,
        // value=1 with no recovery event = active; otherwise resolved.
        status: e.value === '1' && (!e.r_eventid || e.r_eventid === '0') ? 'active' : 'resolved',
        source: 'zabbix' as const,
        ...(this.config
          ? {
              url: `${this.config.url.replace(/\/$/, '')}/tr_events.php?triggerid=${e.objectid}&eventid=${e.eventid}`,
            }
          : {}),
      }
    })
  }

  private mapZabbixSeverity(severity: string): AlertSeverity {
    // Zabbix priorities 0-5 → neutral severity buckets.
    const severityMap: Record<string, AlertSeverity> = {
      '0': 'info', // Not classified
      '1': 'info', // Information
      '2': 'low', // Warning
      '3': 'medium', // Average
      '4': 'high', // High
      '5': 'critical', // Disaster
    }
    return severityMap[severity] || 'info'
  }

  private getSeverityFilter(minSeverity?: AlertSeverity): number[] {
    if (!minSeverity) return []

    const severityOrder: AlertSeverity[] = ['info', 'low', 'medium', 'high', 'critical']

    // Map our severity to Zabbix numeric values
    const severityToZabbix: Record<AlertSeverity, number[]> = {
      info: [0, 1],
      low: [2],
      medium: [3],
      high: [4],
      critical: [5],
      ok: [],
    }

    const minIndex = severityOrder.indexOf(minSeverity)
    if (minIndex === -1) return []

    const result: number[] = []
    for (const o of severityOrder.slice(minIndex)) {
      result.push(...severityToZabbix[o])
    }
    return result
  }

  // ============================================
  // Internal Zabbix API Methods
  // ============================================

  /** Methods that must be called without Authorization header */
  private static readonly UNAUTHENTICATED_METHODS = new Set([
    'apiinfo.version',
    'user.login',
    'user.checkauthentication',
  ])

  // ============================================
  // TopologyCapable Implementation
  // ============================================

  /**
   * Generate a SourceNetwork from Zabbix: nodes from hosts, links from per-host
   * LLDP neighbor items. Standard data only — no maps / netmap module, and no
   * direct SNMP reach (Zabbix is the collector). Scoped by `options.hostGroups`.
   * See `apps/server/docs/design/zabbix-lldp-topology.md`.
   */
  async fetchTopology(options?: Record<string, unknown>): Promise<OriginNetwork[]> {
    const opts = options as ZabbixTopologyOptions | undefined
    // `hostGroups` carries group NAMES (the option picker's value vocabulary);
    // resolve them to groupids here since host.get only filters by id.
    const groupNames = opts?.hostGroups?.filter(Boolean)
    let groupIds: string[] | undefined
    if (groupNames && groupNames.length > 0) {
      const rows = await this.apiRequest<Array<{ groupid: string }>>('hostgroup.get', {
        output: ['groupid'],
        filter: { name: groupNames },
      })
      groupIds = rows.map((r) => r.groupid)
    }

    const hosts = await this.apiRequest<ZabbixHost[]>('host.get', {
      ...(groupIds && groupIds.length > 0 ? { groupids: groupIds } : {}),
      output: ['hostid', 'host', 'name', 'status'],
      selectInterfaces: ['ip', 'dns', 'main', 'type', 'useip'],
      selectInventory: [
        'type',
        'vendor',
        'model',
        'hardware',
        'os',
        'serialno_a',
        'location',
        'name',
      ],
      selectHostGroups: ['groupid', 'name'],
      selectTags: 'extend',
    })

    const { neighborsByHostId, sysDescrByHostId } = await this.fetchLldpData(
      hosts.map((h) => h.hostid),
    )

    const sourceId = this.config?.instanceId ?? 'zabbix'
    return convertZabbixToOriginNetworks(hosts, neighborsByHostId, sysDescrByHostId, {
      sourceId,
      observedAt: Date.now(),
      ...(opts?.groupBy !== undefined ? { groupBy: opts.groupBy } : {}),
      ...(opts?.groupExclude !== undefined ? { groupExclude: opts.groupExclude } : {}),
      ...(opts?.includeExternalNeighbors !== undefined
        ? { includeExternalNeighbors: opts.includeExternalNeighbors }
        : {}),
      ...(opts?.parentTag !== undefined ? { parentTag: opts.parentTag } : {}),
    })
  }

  /**
   * Assemble, per host: (a) LLDP adjacencies from the standard LLDP-MIB items
   * (`lldp.rem.*` + `lldp.loc.if.ifSpeed`), joined per interface by the `[ifName]`
   * suffix in the item NAME (item keys are inconsistently shaped across families);
   * and (b) the host's own SNMP sysDescr (`lldp.sys.desc` / `system.descr`) for
   * device-type derivation. Items are fetched in host-id batches. Hosts without
   * `lldp.rem.*` items yield no neighbors (→ nodes-only).
   */
  private async fetchLldpData(hostIds: string[]): Promise<{
    neighborsByHostId: Map<string, ZabbixLldpNeighbor[]>
    sysDescrByHostId: Map<string, string>
  }> {
    const neighborsByHostId = new Map<string, ZabbixLldpNeighbor[]>()
    const sysDescrByHostId = new Map<string, string>()
    if (hostIds.length === 0) return { neighborsByHostId, sysDescrByHostId }

    const families = [
      'lldp.rem.sysname',
      'lldp.rem.port.id',
      'lldp.rem.chassisid',
      'lldp.loc.if.ifSpeed',
      'lldp.loc.if.ifHighSpeed',
      'lldp.sys.desc',
      'lldp.loc.sys.desc',
      'system.descr',
      'sysDescr',
    ]
    // the host's OWN sysDescr (NOT the per-neighbor lldp.rem.sys.desc)
    const sysDescrKeys = new Set(['lldp.sys.desc', 'lldp.loc.sys.desc'])
    const batches = ZabbixPlugin.chunk(hostIds, LLDP_HOST_BATCH)
    const ifSuffix = /\[([^\]]+)\]\s*$/

    const itemArrays = await mapWithConcurrency(batches, POLL_CONCURRENCY, (batch) =>
      this.apiRequest<Array<{ hostid: string; name: string; key_: string; lastvalue: string }>>(
        'item.get',
        {
          hostids: batch,
          search: { key_: families },
          searchByAny: true,
          output: ['hostid', 'name', 'key_', 'lastvalue'],
        },
      ),
    )

    // group LLDP per-IF data: hostid → ifName → { family: value }; capture sysDescr.
    const byHostIf = new Map<string, Map<string, Record<string, string>>>()
    for (const items of itemArrays) {
      for (const it of items) {
        const family = it.key_.split('[')[0] ?? ''
        if (
          sysDescrKeys.has(family) ||
          family.startsWith('system.descr') ||
          family === 'sysDescr'
        ) {
          const v = (it.lastvalue ?? '').trim()
          // a real sysDescr has spaces; ignore degenerate hostname echoes
          if (v && /\s/.test(v)) {
            const cur = sysDescrByHostId.get(it.hostid)
            if (!cur || v.length > cur.length) sysDescrByHostId.set(it.hostid, v)
          }
          continue
        }
        const ifName = it.name.match(ifSuffix)?.[1]
        if (!ifName) continue
        let ifMap = byHostIf.get(it.hostid)
        if (!ifMap) {
          ifMap = new Map()
          byHostIf.set(it.hostid, ifMap)
        }
        const fields = ifMap.get(ifName) ?? {}
        fields[family] = it.lastvalue
        ifMap.set(ifName, fields)
      }
    }

    for (const [hostId, ifMap] of byHostIf) {
      const neighbors: ZabbixLldpNeighbor[] = []
      for (const [ifName, f] of ifMap) {
        const remSysname = f['lldp.rem.sysname']
        if (!remSysname) continue
        const speedBps =
          Number(f['lldp.loc.if.ifSpeed']) ||
          Number(f['lldp.loc.if.ifHighSpeed']) * 1_000_000 ||
          undefined
        const remPortId = f['lldp.rem.port.id']
        const remChassisId = f['lldp.rem.chassisid']
        neighbors.push({
          localIf: ifName,
          remSysname,
          ...(remPortId !== undefined ? { remPortId } : {}),
          ...(remChassisId !== undefined ? { remChassisId } : {}),
          ...(speedBps !== undefined ? { speedBps } : {}),
        })
      }
      if (neighbors.length > 0) neighborsByHostId.set(hostId, neighbors)
    }
    return { neighborsByHostId, sysDescrByHostId }
  }

  // ============================================
  // ConfigOptionsCapable Implementation
  // ============================================

  /** Dynamic candidates for `optionsSource` schema fields (the host-group filter). */
  async getConfigOptions(key: string): Promise<ConfigOption[]> {
    if (key !== 'hostgroup') return []
    const groups = await this.apiRequest<Array<{ groupid: string; name: string }>>(
      'hostgroup.get',
      {
        output: ['groupid', 'name'],
        sortfield: 'name',
      },
    )
    // value = group NAME, not groupid: scope criteria match node metadata
    // (`hostGroups` holds names), and `groupExclude` compares names too.
    return groups.map((g) => ({ value: g.name, label: g.name }))
  }

  private async apiRequest<T>(
    method: string,
    params: Record<string, unknown> = {},
    opts?: { timeoutMs?: number },
  ): Promise<T> {
    if (!this.config || !this.http) {
      throw new Error('Plugin not initialized')
    }

    const id = ++this.requestId

    const headers: Record<string, string> = {}
    if (!ZabbixPlugin.UNAUTHENTICATED_METHODS.has(method)) {
      headers['Authorization'] = `Bearer ${this.config.token}`
    }

    // JSON-RPC always returns HTTP 200 with an `error` envelope on failure, so
    // HttpClient won't throw — we inspect the body below. HttpClient still
    // handles transport, timeout, and Node-compatible insecure TLS.
    const result = await this.http.json<{
      result?: T
      error?: { message: string; data: string }
    }>('/api_jsonrpc.php', {
      method: 'POST',
      headers,
      body: { jsonrpc: '2.0', method, params, id },
      ...(opts?.timeoutMs !== undefined ? { timeoutMs: opts.timeoutMs } : {}),
    })

    if (result.error) {
      throw new Error(`Zabbix API error: ${result.error.message} - ${result.error.data}`)
    }

    return result.result as T
  }

  /** Maximum staleness (seconds) for an item value to count as "fresh". */
  private static readonly LIVE_DATA_WINDOW_SEC = 300

  /** True iff a Zabbix `lastclock` timestamp falls within the freshness window. */
  private static isFreshClock(lastclock: string, nowSec: number): boolean {
    const t = Number(lastclock)
    return t > 0 && nowSec - t < ZabbixPlugin.LIVE_DATA_WINDOW_SEC
  }

  /** Item keys produced by Zabbix's ICMP poller. */
  private static isIcmpKey(key: string): boolean {
    return key === 'icmpping' || key.startsWith('icmpping[')
  }

  /**
   * Item keys whose `lastclock` reflects Zabbix server activity rather than
   * the device responding. Excluded from "device is alive" inference.
   */
  private static isZabbixInternalKey(key: string): boolean {
    return key.startsWith('zabbix[')
  }

  /**
   * Decide whether a Zabbix host is reachable.
   *
   * We treat the host as up when **any enabled item has fresh data** within
   * the last few minutes. This is monitoring-style agnostic: Agent, SNMP,
   * IPMI, and external scripts all stamp `lastclock` when they store a
   * value, so we don't need separate logic per protocol.
   *
   * Earlier approaches were too narrow:
   * - `agent.ping`/`icmpping` lookup: missed SNMP-only network gear which
   *   has neither item, marking healthy switches as down.
   * - Per-interface `available` flag: not reliably updated on SNMP-only
   *   interfaces in some Zabbix configurations — interfaces stay at
   *   "unknown" even while items poll successfully.
   */
  /**
   * Compute a node's device-state + monitoring-path health by combining two
   * independent signals from Zabbix.
   *
   *  - **Device state** is whether the equipment itself is responding. The
   *    cleanest direct evidence is an ICMP-ping item value — non-zero =
   *    reachable, zero = unreachable. Otherwise we infer `up` from any fresh
   *    item data, and fall back to `unknown` when we have no evidence.
   *  - **Monitoring path** is whether Zabbix can collect data at all. The
   *    host's maintenance flag wins (operator-driven mute); otherwise we
   *    read per-interface `available` (the same value Zabbix paints in its
   *    own UI as the green/red/grey dot).
   *
   * Issued as two parallel API calls so a 50-host topology doesn't pay a
   * sequential round-trip cost per node.
   */
  private async evaluateHostHealth(hostId: string): Promise<NodeMetrics | undefined> {
    const [items, host] = await Promise.all([
      this.fetchHealthItems(hostId),
      this.fetchHostMeta(hostId),
    ])
    // Zabbix returns no host record + no items → this hostId isn't in
    // *this* Zabbix tenant. Stay silent so a different metrics source
    // in the poll loop can own the node.
    if (!host && items.length === 0) return undefined
    const nowSec = Math.floor(Date.now() / 1000)
    const device = ZabbixPlugin.classifyDevice(items, nowSec)
    const monitoring = ZabbixPlugin.classifyMonitoring(host, items, nowSec)
    return {
      status: device.status,
      ...(device.lastSeen !== undefined && { lastSeen: device.lastSeen }),
      monitoring: monitoring.health,
      ...(monitoring.error !== undefined && { monitoringError: monitoring.error }),
    }
  }

  // ---- Signal collection ------------------------------------------------

  private async fetchHealthItems(hostId: string): Promise<HealthItem[]> {
    return this.apiRequest<HealthItem[]>('item.get', {
      output: ['itemid', 'key_', 'lastclock', 'lastvalue'],
      hostids: [hostId],
      filter: { status: '0', state: '0' },
    })
  }

  private async fetchHostMeta(hostId: string): Promise<HostMeta | undefined> {
    const hosts = await this.apiRequest<HostMeta[]>('host.get', {
      output: ['hostid', 'maintenance_status'],
      hostids: [hostId],
      selectInterfaces: ['available', 'error'],
    })
    return hosts[0]
  }

  // ---- Pure classifiers -------------------------------------------------

  /**
   * Map raw items into a device-state verdict.
   *
   * Rules in priority order:
   *
   * 1. **Fresh ICMP wins.** `icmpping=1` → up, `icmpping=0` → down.
   *    Zabbix's own ICMP poller is the cleanest direct "the device is on
   *    the network" signal — when it has a recent verdict, trust it over
   *    anything else, including SNMP polls that may be returning cached or
   *    Zabbix-internal data after the device disappeared.
   * 2. **No ICMP, but real device data is fresh → up.** SNMP / agent items
   *    polled *from* the device count, but we exclude `zabbix[...]` keys
   *    (Zabbix server's internal metrics about the host, e.g. the
   *    `zabbix[host,snmp,available]` flag) — those stay fresh even after
   *    the device goes offline because they reflect the *poller's* state,
   *    not the device's.
   * 3. **No fresh signals at all → `unknown`.**
   *
   * Note: ICMP false-positive cases (ping filtered by ACL while SNMP works
   * fine) are not handled here — the operator should disable / remove the
   * misleading icmpping item if the device's ICMP is intentionally blocked.
   */
  private static classifyDevice(
    items: HealthItem[],
    nowSec: number,
  ): { status: MetricsStatus; lastSeen?: number } {
    const fresh = (i: HealthItem) => ZabbixPlugin.isFreshClock(i.lastclock, nowSec)
    // 1. Fresh ICMP — authoritative.
    const icmp = items.find((i) => ZabbixPlugin.isIcmpKey(i.key_) && fresh(i))
    if (icmp) {
      return icmp.lastvalue === '0' ? { status: 'down' } : { status: 'up', lastSeen: Date.now() }
    }
    // 2. No ICMP signal — fall back to any real device data, skipping Zabbix
    //    server-internal items that don't actually prove the device is up.
    if (
      items.some(
        (i) =>
          !ZabbixPlugin.isIcmpKey(i.key_) && !ZabbixPlugin.isZabbixInternalKey(i.key_) && fresh(i),
      )
    ) {
      return { status: 'up', lastSeen: Date.now() }
    }
    // 3. No evidence either way.
    return { status: 'unknown' }
  }

  /**
   * Map raw host info → monitoring-path health. Mirrors what Zabbix shows
   * the operator in its host list (green/red/grey + "in maintenance").
   */
  private static classifyMonitoring(
    host: HostMeta | undefined,
    items: HealthItem[],
    nowSec: number,
  ): { health: MonitoringHealth; error?: string } {
    if (host?.maintenance_status === '1') return { health: 'paused' }
    const failingIface = host?.interfaces?.find((i) => i.available === '2')
    if (failingIface) {
      return { health: 'failing', ...(failingIface.error ? { error: failingIface.error } : {}) }
    }
    const hasFreshData = items.some((i) => ZabbixPlugin.isFreshClock(i.lastclock, nowSec))
    return { health: hasFreshData ? 'healthy' : 'pending' }
  }

  private async getItemsByIds(itemIds: string[]): Promise<ZabbixItem[]> {
    return this.apiRequest<ZabbixItem[]>('item.get', {
      output: ['itemid', 'hostid', 'name', 'key_', 'lastvalue', 'lastclock'],
      itemids: itemIds,
    })
  }

  /** Max item ids per value `item.get`; Zabbix params bloat past a few hundred. */
  private static readonly ITEM_VALUE_BATCH = 500

  /** Split into fixed-size chunks (matches the `fetchLldpData` batching idiom). */
  private static chunk<T>(items: T[], size: number): T[][] {
    return Array.from({ length: Math.ceil(items.length / size) }, (_, i) =>
      items.slice(i * size, (i + 1) * size),
    )
  }

  /**
   * Get interface traffic items for a host.
   * Searches Agent (`net.if.in[eth0]`) and SNMP
   * (`ifHCInOctets[GigabitEthernet1/0/1]`) counter keys and matches the
   * requested interface by the name resolved from each item's key bracket.
   */
  async getInterfaceItems(
    hostId: string,
    interfaceName?: string,
  ): Promise<{ in: HostItem | null; out: HostItem | null }> {
    const items = await this.apiRequest<ZabbixItem[]>('item.get', {
      output: ['itemid', 'hostid', 'name', 'key_', 'lastvalue'],
      hostids: [hostId],
      search: { key_: ZabbixPlugin.TRAFFIC_KEY_SEARCH },
      searchByAny: true,
      filter: { status: '0', state: '0' },
    })

    let inItem: HostItem | null = null
    let outItem: HostItem | null = null

    for (const item of items) {
      const direction = ZabbixPlugin.trafficDirection(item.key_)
      if (!direction) continue

      // Match by interface name resolved from the key (works for Agent + SNMP)
      if (interfaceName && ZabbixPlugin.interfaceNameOf(item.key_, item.name) !== interfaceName) {
        continue
      }

      const hostItem: HostItem = {
        id: item.itemid,
        hostId: item.hostid,
        name: item.name,
        key: item.key_,
        lastValue: item.lastvalue,
      }

      if (direction === 'in') inItem = hostItem
      else outItem = hostItem
    }

    return { in: inItem, out: outItem }
  }
}
