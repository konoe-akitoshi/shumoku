// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * The `device-read` capability: a source that reads the topology's own devices. The Server hands
 * it the devices to read (those in the merged topology the topology holds a credential for) and
 * the source says how each read went.
 *
 * This is the Server's own contract, not part of core's plugin types: its one implementation is
 * the bundled SNMP source, and the targets are shaped for it (an address and an SNMP community).
 * It is to be made general, and moved to core, when a second kind of device read exists to shape
 * it; until then nothing outside the Server can implement it.
 */

import type { DataSourcePlugin, Snapshot } from '@shumoku/plugin-sdk'
import { pluginRegistry } from './registry.js'

export const DEVICE_READ = 'device-read'

/** One device to read: the address it is read at, and the SNMP community that reads it. */
export interface DeviceReadTarget {
  address: string
  community: string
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

/** A snapshot of the devices read, and each target's outcome. */
export interface DeviceReadSnapshot extends Snapshot {
  targets: DeviceReadOutcome[]
}

export interface DeviceReadCapable {
  readDevices(targets: readonly DeviceReadTarget[]): Promise<DeviceReadSnapshot>
}

export function hasDeviceReadCapability(
  plugin: DataSourcePlugin,
): plugin is DataSourcePlugin & DeviceReadCapable {
  return plugin.capabilities.includes(DEVICE_READ)
}

/** Whether sources of this data-source type read devices. */
export function readsDevices(type: string): boolean {
  return pluginRegistry.getInfo(type)?.capabilities.includes(DEVICE_READ) ?? false
}
