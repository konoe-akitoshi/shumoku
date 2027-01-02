import { fetchSourceTopology } from './source-topology.js'

/**
 * Data Source Service
 * Manages data source connections using plugin architecture
 */

import type { Alert, AlertQueryOptions, DataSourcePlugin, OriginNetwork } from '@shumoku/plugin-sdk'
import { generateId, getDatabase, timestamp } from '../db/index.js'
import type { Database } from '../db/sqlite.js'
import {
  hasAlertsCapability,
  hasHostsCapability,
  hasTopologyCapability,
  pluginRegistry,
} from '../plugins/index.js'
import { parseSyncOptions } from '../plugins/sync-options.js'
import type {
  ConnectionResult,
  DiscoveredMetric,
  Host,
  HostItem,
  InterfaceNeighbor,
} from '../plugins/types.js'
import { TOPOLOGY_CAPABILITIES } from '../plugins/types.js'
import type {
  DataSource,
  DataSourceInput,
  DataSourceStatus,
  DataSourceType,
  PollingOverride,
} from '../types.js'

interface DataSourceRow {
  id: string
  name: string
  type: string
  config_json: string
  status: string
  status_message: string | null
  last_checked_at: number | null
  fail_count: number
  created_at: number
  updated_at: number
  polling_json: string | null
}

function parsePolling(json: string | null): PollingOverride | undefined {
  if (!json) return undefined
  try {
    const value = JSON.parse(json) as Record<string, unknown>
    const out: PollingOverride = {}
    for (const key of ['alertsMs', 'metricsMs'] as const) {
      const n = value[key]
      if (typeof n === 'number' && Number.isFinite(n) && n >= 0) out[key] = n
    }
    return Object.keys(out).length > 0 ? out : undefined
  } catch {
    return undefined
  }
}

/** The override to store: only the set, sane values; null when none is left. */
function pollingJson(polling: PollingOverride | null | undefined): string | null {
  const clean = parsePolling(polling ? JSON.stringify(polling) : null)
  return clean ? JSON.stringify(clean) : null
}

export interface AttachedTopology {
  topologyId: string
  name: string
}

function rowToDataSource(row: DataSourceRow): DataSource {
  const polling = parsePolling(row.polling_json)
  return {
    id: row.id,
    name: row.name,
    type: row.type as DataSourceType,
    configJson: row.config_json,
    status: row.status as DataSourceStatus,
    ...(row.status_message !== null ? { statusMessage: row.status_message } : {}),
    ...(row.last_checked_at !== null ? { lastCheckedAt: row.last_checked_at } : {}),
    failCount: row.fail_count,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    ...(polling !== undefined ? { polling } : {}),
  }
}

/**
 * A host-side store of alerts pushed to a data source (e.g. by a webhook). A plugin that reads
 * pushed alerts exposes `setAlertStore`; the host hands it the same store the webhook route
 * writes to.
 */
export interface PushedAlertStore {
  getAlerts(dataSourceId: string, options?: AlertQueryOptions): Alert[]
}

export class DataSourceService {
  private db: Database
  private alertStore: PushedAlertStore | null

  constructor(options: { alertStore?: PushedAlertStore } = {}) {
    this.db = getDatabase()
    this.alertStore = options.alertStore ?? null
  }

  /**
   * Get all data sources
   */
  list(): DataSource[] {
    const rows = this.db
      .query('SELECT * FROM data_sources ORDER BY created_at DESC')
      .all() as DataSourceRow[]
    return rows.map(rowToDataSource)
  }

  /**
   * Get data sources by capability.
   *
   * `topology` is broadened to cover anything that can contribute
   * topology content to a project:
   *   - explicit `topology` capability (NetBox-style fetchers)
   *   - `autoscan` capability (seed-crawl scanners — produce a
   *     topology snapshot via `scan()`)
   *   - `device-read` capability (SNMP — reads the topology's own devices)
   *   - `manual` type (human-typed snapshots via the editor; the
   *     plugin has no upstream and therefore no capability flag, but
   *     it still produces topology observations and is structurally
   *     parallel to the other sources)
   */
  listByCapability(capability: 'topology' | 'metrics' | 'alerts'): DataSource[] {
    const all = this.list()
    return all.filter((ds) => {
      if (capability === 'topology' && ds.type === 'manual') return true
      const pluginInfo = pluginRegistry.getInfo(ds.type)
      if (!pluginInfo) return false
      if (capability === 'topology') {
        return pluginInfo.capabilities.some((c) => TOPOLOGY_CAPABILITIES.includes(c))
      }
      return pluginInfo.capabilities.includes(capability)
    })
  }

  /**
   * Get a single data source by ID
   */
  get(id: string): DataSource | null {
    const row = this.db.query('SELECT * FROM data_sources WHERE id = ?').get(id) as
      | DataSourceRow
      | undefined
    return row ? rowToDataSource(row) : null
  }

  listAttachedTopologies(id: string): AttachedTopology[] {
    const rows = this.db
      .query(
        `SELECT t.id AS topology_id, t.name
         FROM topology_data_sources tds
         JOIN topologies t ON t.id = tds.topology_id
         WHERE tds.data_source_id = ?
         ORDER BY t.name ASC`,
      )
      .all(id) as { topology_id: string; name: string }[]
    return rows.map((row) => ({ topologyId: row.topology_id, name: row.name }))
  }

  /**
   * Find a data source by its webhook secret (stored in config JSON)
   */
  findByWebhookSecret(secret: string): DataSource | null {
    const rows = this.db
      .query("SELECT * FROM data_sources WHERE type = 'grafana'")
      .all() as DataSourceRow[]
    for (const row of rows) {
      try {
        const config = JSON.parse(row.config_json)
        if (config.webhookSecret === secret) {
          return rowToDataSource(row)
        }
      } catch {
        // skip invalid config
      }
    }
    return null
  }

  /**
   * Get a data source by name
   */
  getByName(name: string): DataSource | null {
    const row = this.db.query('SELECT * FROM data_sources WHERE name = ?').get(name) as
      | DataSourceRow
      | undefined
    return row ? rowToDataSource(row) : null
  }

  /**
   * Create a new data source
   */
  async create(input: DataSourceInput): Promise<DataSource> {
    // Validate plugin type exists
    if (!pluginRegistry.has(input.type)) {
      throw new Error(`Unknown data source type: ${input.type}`)
    }

    let configJson = input.configJson

    // Generate webhookSecret if Grafana with useWebhook enabled
    if (input.type === 'grafana') {
      const config = JSON.parse(configJson)
      if (config.useWebhook && !config.webhookSecret) {
        const { nanoid } = await import('nanoid')
        config.webhookSecret = nanoid(32)
        configJson = JSON.stringify(config)
      }
    }

    const id = await generateId()
    const now = timestamp()

    this.db
      .query(
        `INSERT INTO data_sources (id, name, type, config_json, created_at, updated_at, polling_json)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(id, input.name, input.type, configJson, now, now, pollingJson(input.polling))

    // oxlint-disable-next-line typescript/no-non-null-assertion -- temporary ignored: related #65
    return this.get(id)!
  }

  /**
   * Update an existing data source
   */
  async update(id: string, input: Partial<DataSourceInput>): Promise<DataSource | null> {
    const existing = this.get(id)
    if (!existing) {
      return null
    }

    const updates: string[] = []
    const values: (string | number | null)[] = []

    if (input.name !== undefined) {
      updates.push('name = ?')
      values.push(input.name)
    }
    if (input.type !== undefined) {
      if (!pluginRegistry.has(input.type)) {
        throw new Error(`Unknown data source type: ${input.type}`)
      }
      updates.push('type = ?')
      values.push(input.type)
    }
    if (input.configJson !== undefined) {
      const newConfig = JSON.parse(input.configJson)
      const type = input.type ?? existing.type

      // The form submits the full config including secret values (they are
      // returned to the admin-only UI and masked there), so there's nothing to
      // preserve here — store as provided. Still auto-provision a Grafana
      // webhook secret when the webhook is enabled and none was supplied.
      if (type === 'grafana' && newConfig.useWebhook && !newConfig.webhookSecret) {
        const { nanoid } = await import('nanoid')
        newConfig.webhookSecret = nanoid(32)
      }

      updates.push('config_json = ?')
      values.push(JSON.stringify(newConfig))
    }

    if (input.polling !== undefined) {
      updates.push('polling_json = ?')
      values.push(pollingJson(input.polling))
    }

    if (updates.length === 0) {
      return existing
    }

    updates.push('updated_at = ?')
    values.push(timestamp())
    values.push(id)

    // Clear cached plugin instance on update
    pluginRegistry.removeInstance(id)

    this.db.query(`UPDATE data_sources SET ${updates.join(', ')} WHERE id = ?`).run(...values)

    return this.get(id)
  }

  /**
   * Delete a data source
   */
  delete(id: string): boolean {
    // Clear cached plugin instance
    pluginRegistry.removeInstance(id)

    const result = this.db.query('DELETE FROM data_sources WHERE id = ?').run(id)
    return result.changes > 0
  }

  /**
   * Get a plugin instance for a data source
   */
  async getPlugin(id: string): Promise<DataSourcePlugin | null> {
    const dataSource = this.get(id)
    if (!dataSource) {
      return null
    }

    const config = JSON.parse(dataSource.configJson)
    const plugin = await pluginRegistry.getInstance(id, dataSource.type, config)

    // Set dataSourceId for plugins that need it (e.g., GrafanaPlugin for DB-based alerts)
    if ('setDataSourceId' in plugin && typeof plugin.setDataSourceId === 'function') {
      plugin.setDataSourceId(id)
    }
    // Hand pushed-alert stores to plugins that read them (e.g. a webhook-fed alerts plugin)
    if (
      this.alertStore &&
      'setAlertStore' in plugin &&
      typeof plugin.setAlertStore === 'function'
    ) {
      plugin.setAlertStore(this.alertStore)
    }

    return plugin
  }

  /**
   * Test connection to a data source
   */
  async testConnection(id: string): Promise<ConnectionResult> {
    const plugin = await this.getPlugin(id)
    if (!plugin) {
      return { success: false, message: 'Data source not found' }
    }

    return plugin.testConnection()
  }

  /**
   * Get hosts from a data source (if supported)
   */
  async getHosts(id: string): Promise<Host[]> {
    const plugin = await this.getPlugin(id)
    if (!plugin || !hasHostsCapability(plugin)) {
      return []
    }

    return plugin.getHosts()
  }

  /**
   * Get host items from a data source (if supported)
   */
  async getHostItems(id: string, hostId: string): Promise<HostItem[]> {
    const plugin = await this.getPlugin(id)
    if (!plugin || !hasHostsCapability(plugin)) {
      return []
    }

    return plugin.getHostItems?.(hostId) || []
  }

  /**
   * Get interface neighbours (LLDP/CDP) for a host from a data source
   * (if supported). Used by link mapping to resolve a link's interface.
   */
  async getInterfaceNeighbors(id: string, hostId: string): Promise<InterfaceNeighbor[]> {
    const plugin = await this.getPlugin(id)
    if (!plugin || !hasHostsCapability(plugin)) {
      return []
    }

    return plugin.getInterfaceNeighbors?.(hostId) || []
  }

  /**
   * Discover all metrics for a host from a data source (if supported)
   */
  async discoverMetrics(id: string, hostId: string): Promise<DiscoveredMetric[]> {
    const plugin = await this.getPlugin(id)
    if (!plugin || !hasHostsCapability(plugin)) {
      return []
    }

    return plugin.discoverMetrics?.(hostId) || []
  }

  /**
   * Fetch topology from a data source (if supported)
   */
  async fetchTopology(
    id: string,
    options?: Record<string, unknown>,
  ): Promise<OriginNetwork[] | null> {
    const plugin = await this.getPlugin(id)
    if (!plugin || !hasTopologyCapability(plugin)) {
      return null
    }

    return fetchSourceTopology(plugin, id, options)
  }

  /**
   * Fetch topology with options parsed from JSON string
   */
  async fetchTopologyWithOptionsJson(
    dataSourceId: string,
    optionsJson?: string,
  ): Promise<OriginNetwork[] | null> {
    const plugin = await this.getPlugin(dataSourceId)
    if (!plugin) return null
    const options = parseSyncOptions(plugin.type, optionsJson)
    return this.fetchTopology(dataSourceId, options)
  }

  /**
   * Get filter options for a data source (NetBox only)
   */
  async getFilterOptions(id: string): Promise<{
    sites: { slug: string; name: string }[]
    tags: { slug: string; name: string }[]
  } | null> {
    const plugin = await this.getPlugin(id)
    if (!plugin || plugin.type !== 'netbox') {
      return null
    }
    return (plugin as import('shumoku-plugin-netbox').NetBoxPlugin).getFilterOptions()
  }

  /**
   * Check if a data source supports alerts
   */
  async hasAlertsCapability(id: string): Promise<boolean> {
    const plugin = await this.getPlugin(id)
    return plugin !== null && hasAlertsCapability(plugin)
  }

  /**
   * Get plugin info for a type
   */
  getPluginInfo(type: string) {
    return pluginRegistry.getInfo(type)
  }

  /**
   * Get all registered plugin types
   */
  getRegisteredTypes() {
    return pluginRegistry.getRegisteredTypes()
  }

  /**
   * Update health status for a data source
   */
  updateHealthStatus(
    id: string,
    status: DataSourceStatus,
    message?: string,
    failCount?: number,
  ): void {
    const now = timestamp()
    this.db
      .query(
        `UPDATE data_sources
         SET status = ?, status_message = ?, last_checked_at = ?, fail_count = ?
         WHERE id = ?`,
      )
      .run(status, message ?? null, now, failCount ?? 0, id)
  }

  /**
   * Increment fail count for a data source
   */
  incrementFailCount(id: string): number {
    const ds = this.get(id)
    if (!ds) return 0
    const newCount = ds.failCount + 1
    this.updateHealthStatus(id, 'disconnected', ds.statusMessage, newCount)
    return newCount
  }

  /**
   * Reset fail count on successful connection
   */
  resetFailCount(id: string): void {
    this.updateHealthStatus(id, 'connected', undefined, 0)
  }
}
