// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * SNMP — a source that reads the devices of the topology itself: their ports, model and LLDP
 * neighbours. Unlike a source that reaches out from its own configuration, it is handed its
 * targets: the devices in the merged topology that the topology holds a credential for
 * (`device-access`). It is attached, synced, cleared and detached like any source.
 *
 * The reading is the Server's (`discovery/deep-read`); this plugin is the source around it. It
 * has no configuration: which devices it reads and with which credential are the topology's
 * device settings.
 */

import type {
  ConnectionResult,
  DataSourceCapability,
  DataSourcePlugin,
  DeviceReadCapable,
  DeviceReadSnapshot,
  DeviceReadTarget,
  PluginRegistryInterface,
} from '@shumoku/core'
import { deepReadDevices } from '../discovery/deep-read.js'

/** The data-source type of the SNMP source. */
export const SNMP_TYPE = 'snmp'

/** How long one device has to answer each request. */
const READ_TIMEOUT_MS = 1500

export class SnmpPlugin implements DataSourcePlugin, DeviceReadCapable {
  readonly type = SNMP_TYPE
  readonly displayName = 'SNMP'
  readonly capabilities: readonly DataSourceCapability[] = ['device-read']
  /** The data source's id: the read names its nodes and links under it. */
  private sourceId: string = SNMP_TYPE

  initialize(_config: unknown): void {}

  setDataSourceId(id: string): void {
    this.sourceId = id
  }

  async testConnection(): Promise<ConnectionResult> {
    return { success: true, message: 'Reads the devices of the topologies it is attached to' }
  }

  async readDevices(targets: readonly DeviceReadTarget[]): Promise<DeviceReadSnapshot> {
    const capturedAt = Date.now()
    const readable = targets.flatMap((t) => {
      const community =
        t.credential.method === 'snmp' ? t.credential.params['community'] : undefined
      return community ? [{ address: t.address, community, timeoutMs: READ_TIMEOUT_MS }] : []
    })
    const skipped = targets
      .filter((t) => !readable.some((r) => r.address === t.address))
      .map((t) => ({
        address: t.address,
        status: 'failed' as const,
        error: `No SNMP community for ${t.address}`,
      }))
    const result = await deepReadDevices(readable, this.sourceId)
    const outcomes = [...result.outcomes, ...skipped]
    return {
      status:
        result.partial || skipped.length > 0 ? 'partial' : result.readCount === 0 ? 'empty' : 'ok',
      ...(result.warnings.length > 0 && { warnings: result.warnings }),
      capturedAt,
      source: result.source,
      targets: outcomes,
    }
  }
}

export function registerSnmpPlugin(registry: PluginRegistryInterface): void {
  // No configSchema: the devices it reads and their credentials are the topology's settings.
  registry.registerDescriptor(
    { type: SNMP_TYPE, displayName: 'SNMP', capabilities: ['device-read'] },
    () => new SnmpPlugin(),
  )
}
