// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * What a sync asks a source for, by what the source can do. One function for the sync of all
 * sources and the sync of one, so the two ask every kind of source the same way:
 *
 * - `device-read` (SNMP): the Server hands it the topology's devices it holds a credential for;
 *   what it read is folded into what it held (`readDevicesInto`).
 * - `autoscan`: the Server hands it the addresses it knows (`seeds`) and their SNMP communities.
 * - `topology`: it fetches from its own configuration.
 */

import type { DataSourcePlugin, Origin } from '@shumoku/plugin-sdk'
import { getDatabase } from '../db/index.js'
import type { SourceNetwork } from '../observation/types.js'
import { parseSyncOptions } from '../plugins/sync-options.js'
import {
  hasAutoscanCapability,
  hasDeviceReadCapability,
  hasTopologyCapability,
} from '../plugins/types.js'
import type { TopologyDataSource } from '../types.js'
import { readDevicesInto } from './deep-read-service.js'
import { deviceNodes, resolveReadTargets } from './device-access.js'
import type { ObservationsService } from './observations.js'
import { collapseOriginNetworks, fetchSourceTopology } from './source-topology.js'
import type { TopologyService } from './topology.js'

export interface FetchedSource {
  source: SourceNetwork | null
  origin?: Origin
  status: 'ok' | 'partial' | 'failed' | 'empty'
  statusMessage?: string
  warnings?: string[]
  /** When to record it at, when the source knows better than the moment the fetch began. */
  capturedAt?: number
}

export async function fetchFromSource(
  topologyId: string,
  attached: TopologyDataSource,
  plugin: DataSourcePlugin,
  deps: { topologyService: TopologyService; observationsService: ObservationsService },
  options: { seeds: string[] },
): Promise<FetchedSource> {
  if (hasDeviceReadCapability(plugin)) {
    const parsed = await deps.topologyService.getParsed(topologyId)
    if (!parsed) throw new Error(`Topology ${topologyId} could not be read for its devices`)
    const read = await readDevicesInto(
      topologyId,
      attached.dataSourceId,
      plugin,
      parsed,
      deps.observationsService,
    )
    return {
      source: read.source,
      status: read.status,
      capturedAt: read.capturedAt,
      ...(read.statusMessage && { statusMessage: read.statusMessage }),
      ...(read.warnings && { warnings: read.warnings }),
    }
  }
  if (hasAutoscanCapability(plugin)) {
    // Per-target SNMP communities from the devices' credentials; the plugin sees a flat
    // address → community map and uses it wherever a key matches.
    const credentials = await resolveCredentialsForAutoscan(topologyId, deps.topologyService)
    const snapshot = await plugin.scan({ seeds: options.seeds, credentials })
    return {
      source: snapshot.source,
      status: snapshot.status,
      ...(snapshot.statusMessage && { statusMessage: snapshot.statusMessage }),
      ...(snapshot.warnings && { warnings: snapshot.warnings }),
    }
  }
  if (hasTopologyCapability(plugin)) {
    const opts = parseSyncOptions(plugin.type, attached.optionsJson)
    const networks = await fetchSourceTopology(plugin, attached.dataSourceId, opts)
    const { source, origin } = collapseOriginNetworks(networks)
    return { source, origin, status: source.network.nodes.length > 0 ? 'ok' : 'empty' }
  }
  throw new Error(
    `Plugin ${plugin.type} cannot supply topology (no device-read, autoscan or topology capability)`,
  )
}

/**
 * Map every management IP the topology knows to the SNMP community that reads
 * it. Keyed by the node's address, valued by the credential its `device_access` row points at.
 *
 * The address comes from the RESOLVED record's device attributes (a switch's address may only
 * exist after composition merges the ARP view onto its chassis-MAC node); the credential comes
 * from the Discovery feature's own table, keyed by the resolved node id — which IS the entity
 * id. No inheritance and no topology default: a node without a row (or with mode `disabled`)
 * is simply not read.
 */
export async function resolveCredentialsForAutoscan(
  topologyId: string,
  topologyService: TopologyService,
): Promise<Record<string, string>> {
  const parsed = await topologyService.getParsed(topologyId)
  if (!parsed) return {}
  const result: Record<string, string> = {}
  for (const target of resolveReadTargets(topologyId, deviceNodes(parsed))) {
    result[target.address] = target.community
  }
  return result
}

/**
 * Management addresses already known for this topology, whichever source
 * contributed them — the work list for the deep-read pass.
 *
 * A credential-free sweep answers "what is at this address"; it cannot answer
 * "what does this device see", because neighbour tables need a credential. So
 * the two halves of discovery meet here: the sweep (or any other source) turns
 * a bare address into an identified device, composition merges it with what
 * other sources knew about that same device, and this hands the merged set
 * back to the scanner as seeds so it can go read them properly.
 *
 * Why this matters concretely: a wireless controller reports its uplink
 * switches only as an LLDP chassis MAC, with no address at all. Such a device
 * is unreachable by definition — until a sweep of its segment supplies the
 * address, the merge attaches it to the controller's node, and the address
 * shows up here. Seeding from the merged nodes' attributes rather than from the operator's
 * target list is what closes that loop.
 *
 * Addresses are read from the contribution store rather than the project
 * overlay because the overlay only holds the operator's own curation; a device
 * discovered by a plugin lives in its source's contribution.
 */
export function resolveSeedsForAutoscan(topologyId: string): string[] {
  const rows = getDatabase()
    .query(
      `SELECT DISTINCT ci.key_value AS ip
         FROM contribution_identity ci
         JOIN contribution_element ce ON ce.id = ci.element_id
        WHERE ci.topology_id = ? AND ci.key_type = 'address' AND ce.kind = 'node'`,
    )
    .all(topologyId) as Array<{ ip: string }>
  return rows.map((r) => r.ip).filter((ip) => ip.length > 0)
}
