// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only
// For commercial licensing, contact: contact@shumoku.dev

/**
 * Reading the topology's devices — the glue between the Devices screen, the sync, and the sources
 * that read devices (`device-read`, the SNMP source).
 *
 * A device read is a source like any other: the SNMP source is attached to the topology, its
 * reading is its contribution, and the sync, Clear, Rebuild and detach treat it as they treat any
 * source. What sets it apart is its input: the Server hands it the devices to read (those in the
 * merged topology the topology holds a credential for), and it says how each read went. A read
 * that failed says nothing of whether the device is there, so the device's last reading stays;
 * a device that may no longer be read (excluded, or its credential taken away) is taken out.
 *
 * The reading itself lives in `../discovery/deep-read`, behind the SNMP plugin.
 */

import type { inputModel } from '@shumoku/core'
import { type DataSourcePlugin } from '@shumoku/plugin-sdk'
import { getDatabase, timestamp } from '../db/index.js'
import { trialDevices } from '../discovery/credential-trial.js'
import { asEntityId, type SourceNetwork } from '../observation/types.js'
import {
  type DeviceReadCapable,
  hasDeviceReadCapability,
  readsDevices,
} from '../plugins/device-read.js'
import { SNMP_TYPE } from '../plugins/snmp-plugin.js'
import { credentialsForTrial } from './credentials.js'
import type { DataSourceService } from './datasource.js'
import {
  applyTrialResult,
  deviceNodes,
  type ReadOutcome,
  recordReadOutcomes,
  resolveReadTargets,
  resolveTrialCandidates,
} from './device-access.js'
import { resolveEntityAlias } from './entity-registry.js'
import type { ObservationsService, TopologyObservation } from './observations.js'
import type { TopologySourcesService } from './topology-sources.js'
import type { ParsedTopology, TopologyService } from './topology.js'

/**
 * Where the SNMP source is put when the first read attaches it: first in the order, where the
 * built-in device read stood. People can move it like any source.
 */
const FIRST_READ_PRIORITY = 100

/** The sources attached to the topology that read its devices. */
export function deviceReadSourceIds(topologyId: string): string[] {
  const rows = getDatabase()
    .query(
      `SELECT tds.data_source_id AS id, ds.type FROM topology_data_sources tds
         JOIN data_sources ds ON ds.id = tds.data_source_id
        WHERE tds.topology_id = ? AND tds.purpose = 'topology'
        ORDER BY tds.priority DESC, tds.created_at`,
    )
    .all(topologyId) as Array<{ id: string; type: string }>
  return rows.filter((r) => readsDevices(r.type)).map((r) => r.id)
}

/**
 * The sources that read the topology's devices, attaching one when none does: the first read of
 * a topology attaches the SNMP source (an existing one when the Server has it, else a new one),
 * which then shows in the topology's sources like any other and can be detached.
 */
export async function ensureDeviceReadSources(
  topologyId: string,
  dataSources: DataSourceService,
  topologySources: TopologySourcesService,
): Promise<string[]> {
  const attached = deviceReadSourceIds(topologyId)
  if (attached.length > 0) return attached
  const existing = dataSources.list().find((ds) => readsDevices(ds.type))
  const source =
    existing ?? (await dataSources.create({ name: 'SNMP', type: SNMP_TYPE, configJson: '{}' }))
  await topologySources.add(topologyId, {
    dataSourceId: source.id,
    purpose: 'topology',
    priority: FIRST_READ_PRIORITY,
  })
  return [source.id]
}

/** What a read is about to do, so the operator can agree to it first. */
export interface ReadPlan {
  /** Devices that have no credential and will have the credentials tried on them. */
  toTry: number
  /** Credentials that will be tried (most-used first). */
  credentials: number
  /** Lost devices (their last read failed) that will be retried with the OTHER credentials. */
  retryLost: number
  /** At most this many SNMP requests are sent for the trial. */
  requests: number
  /** Devices that already hold a credential and will be read in full. */
  toRead: number
}

/** What the trial found. */
export interface TrialSummary {
  tried: number
  /** Devices that answered a credential — it is now on their row. */
  matched: number
  /** Devices that answered none of the credentials tried on them. */
  silent: number
}

/** What a read did: the recorded observation (null when nothing was readable),
 *  how each device's read went, and what the trial found. */
export interface DeepReadRun {
  observation: TopologyObservation | null
  /** Whether a source's contribution changed, so the drawing must be made again. */
  changed: boolean
  outcomes: ReadOutcome[]
  trial: TrialSummary
  plan: ReadPlan
}

const NO_TRIAL: TrialSummary = { tried: 0, matched: 0, silent: 0 }

/**
 * Say what a read would do, without sending anything. A device named in
 * `entityIds` is tried even if it answered none of the credentials before (a
 * person asked for exactly that device); a broad read skips those until the
 * topology's credentials change. Null when the topology does not exist.
 */
export async function planDeepRead(
  topologyId: string,
  entityIds: readonly string[] | null,
  topologies: TopologyService,
): Promise<ReadPlan | null> {
  const parsed = await topologies.getParsed(topologyId)
  if (!parsed) return null
  const only = entityIds ? new Set(entityIds) : undefined
  const credentials = credentialsForTrial(topologyId).length
  const candidates =
    credentials > 0
      ? resolveTrialCandidates(topologyId, deviceNodes(parsed), {
          ...(only !== undefined ? { only } : {}),
          force: only !== undefined,
        })
      : []
  const retryLost = candidates.filter((c) => c.skipCredentialId !== undefined).length
  const toTry = candidates.length - retryLost
  return {
    toTry,
    credentials,
    retryLost,
    requests: toTry * credentials + retryLost * Math.max(0, credentials - 1),
    toRead: resolveReadTargets(topologyId, deviceNodes(parsed), only).length,
  }
}

/** What one device-read source read, folded into what it held: the contribution to record. */
export interface DeviceRead {
  source: SourceNetwork
  /**
   * When the reading was folded into what the source held: the moment to record it at. Taken
   * after the read, not before it, so a read that started earlier but folded later is not taken
   * for an older one and turned away.
   */
  capturedAt: number
  status: 'ok' | 'partial' | 'failed' | 'empty'
  statusMessage?: string
  warnings?: string[]
  outcomes: ReadOutcome[]
}

/**
 * Read the topology's devices with one device-read source and fold what it read into what the
 * source held. The devices read are those of the merged topology the topology holds a credential
 * for (`only` narrows them). A device read again replaces what the source held of it; a device
 * whose read failed, or that this read did not ask for, keeps its last reading; a device that may
 * no longer be read is taken out, with the neighbours only it named. How each device's read went
 * is written on its access row. The caller records the result as the source's contribution.
 */
export async function readDevicesInto(
  topologyId: string,
  sourceId: string,
  plugin: DataSourcePlugin & DeviceReadCapable,
  parsed: ParsedTopology,
  observations: ObservationsService,
  only?: ReadonlySet<string>,
): Promise<DeviceRead> {
  const readable = resolveReadTargets(topologyId, deviceNodes(parsed), only)
  if (readable.length === 0) {
    const prior = observations.getContribution(topologyId, sourceId)
    const kept = prior ? keepReadable(prior, readableOf(topologyId, sourceId)) : emptySource()
    return {
      source: kept,
      capturedAt: Date.now(),
      status: kept.network.nodes.length > 0 ? 'ok' : 'empty',
      outcomes: [],
    }
  }
  const snapshot = await plugin.readDevices(
    readable.map((t) => ({ address: t.address, community: t.community })),
  )
  const entityByAddress = new Map(readable.map((t) => [t.address, t.entityId]))
  const outcomes: ReadOutcome[] = snapshot.targets.flatMap((o) => {
    const entityId = entityByAddress.get(o.address)
    return entityId ? [{ entityId, status: o.status, ...(o.error ? { error: o.error } : {}) }] : []
  })
  recordReadOutcomes(topologyId, outcomes, Date.now())

  const fresh = snapshot.source ?? emptySource()
  // A device whose neighbours were read states its links whole; its prior links are replaced.
  const whole = new Set(snapshot.targets.filter((o) => o.status === 'ok').map((o) => o.address))
  const linksRead = new Set(
    fresh.network.nodes.flatMap((n) => (n.address && whole.has(n.address) ? [n.id] : [])),
  )
  // A device turned off while it was being read is left out: the read knows whom it read at each
  // address, so the device's access is asked again now, not when the read was planned.
  const readFor = new Map(
    fresh.network.nodes.flatMap((n) => {
      const entityId = n.address ? entityByAddress.get(n.address) : undefined
      return entityId ? [[n.id, entityId] as const] : []
    }),
  )
  // What the source holds is read only now that the devices have answered, so a read that ran
  // alongside this one (the Devices screen's Read during a sync) is folded in, not overwritten.
  const prior = observations.getContribution(topologyId, sourceId)
  const merged = keepReadable(
    mergeReadIntoSnapshot(prior, fresh, linksRead),
    readableOf(topologyId, sourceId, readFor),
  )
  // When no device answered there is nothing to fold in: the read failed, and what the source
  // held stays as it is (a failed record replaces nothing).
  const answered = snapshot.targets.filter((o) => o.status !== 'failed').length
  const asked = snapshot.targets.length
  return {
    source: merged,
    capturedAt: Date.now(),
    status: answered === 0 ? 'failed' : snapshot.status === 'failed' ? 'partial' : snapshot.status,
    ...(answered < asked && {
      statusMessage:
        answered === 0
          ? `None of the ${asked} devices answered`
          : `${answered} of ${asked} devices answered`,
    }),
    ...(snapshot.warnings && { warnings: snapshot.warnings }),
    outcomes,
  }
}

function emptySource(): SourceNetwork {
  return { network: { nodes: [], links: [] } }
}

/**
 * Read devices and record the result into the topology: the Read action of the Devices screen.
 *
 * Devices that have no credential yet are first tried with each credential the
 * topology links (see `discovery/credential-trial`); the one that answers is
 * written onto the device, and a device that answers none is remembered so it
 * is not tried again until the credentials change. A lost device (it had a
 * credential and the last read failed) is retried with the OTHER credentials
 * once the credentials have changed; if none answers it is left as it was.
 * Then every device holding a credential — including the ones just found — is
 * read in full by each source that reads the topology's devices (the first read
 * attaches the SNMP source). `entityIds` narrows the read to those devices;
 * `null` reads everything. There is deliberately no fallback credential.
 * Returns null when the topology does not exist.
 */
export async function runDeepRead(
  topologyId: string,
  entityIds: readonly string[] | null,
  deps: {
    topologies: TopologyService
    observations: ObservationsService
    dataSources: DataSourceService
    topologySources: TopologySourcesService
  },
): Promise<DeepReadRun | null> {
  const { topologies, observations } = deps
  const plan = await planDeepRead(topologyId, entityIds, topologies)
  if (!plan) return null
  const parsed = await topologies.getParsed(topologyId)
  if (!parsed) return null
  const only = entityIds ? new Set(entityIds) : undefined

  let trial = NO_TRIAL
  if (plan.toTry + plan.retryLost > 0) {
    const candidates = resolveTrialCandidates(topologyId, deviceNodes(parsed), {
      ...(only !== undefined ? { only } : {}),
      force: only !== undefined,
    })
    const found = await trialDevices(candidates, credentialsForTrial(topologyId))
    const retrying = new Set(
      candidates.filter((c) => c.skipCredentialId !== undefined).map((c) => c.entityId),
    )
    applyTrialResult(
      topologyId,
      { matched: found.matched, silent: found.silent.filter((id) => !retrying.has(id)) },
      Date.now(),
    )
    trial = { tried: candidates.length, matched: found.matched.length, silent: found.silent.length }
  }

  if (resolveReadTargets(topologyId, deviceNodes(parsed), only).length === 0) {
    return { observation: null, changed: false, outcomes: [], trial, plan }
  }
  const sourceIds = await ensureDeviceReadSources(
    topologyId,
    deps.dataSources,
    deps.topologySources,
  )
  let observation: TopologyObservation | null = null
  let changed = false
  const outcomes: ReadOutcome[] = []
  for (const sourceId of sourceIds) {
    const plugin = await deps.dataSources.getPlugin(sourceId)
    if (!plugin || !hasDeviceReadCapability(plugin)) continue
    const read = await readDevicesInto(topologyId, sourceId, plugin, parsed, observations, only)
    outcomes.push(...read.outcomes)
    observation = await observations.record({
      topologyId,
      sourceId,
      capturedAt: read.capturedAt,
      status: read.status,
      ...(read.statusMessage && { statusMessage: read.statusMessage }),
      source: read.source,
    })
    if (observation.contributionChanged) changed = true
  }
  return { observation, changed, outcomes, trial, plan }
}

/**
 * What a device-read source has read stays in the drawing only while the device can be read:
 * enabled, with a credential the topology links. Turning that off (excluding the device, taking
 * its credential away or deleting it, unlinking the credential from the topology) is a person's
 * choice, so the device's reading is taken out at once, with the neighbours and links only it
 * brought. A read that merely failed takes nothing out: the device is `lost`, and its last
 * reading stays. Returns whether the drawing changed.
 */
export async function withdrawUnreadable(
  topologyId: string,
  observations: ObservationsService,
): Promise<boolean> {
  let changed = false
  for (const sourceId of deviceReadSourceIds(topologyId)) {
    const prior = observations.getContribution(topologyId, sourceId)
    if (!prior) continue
    const kept = keepReadable(prior, readableOf(topologyId, sourceId))
    if (kept === prior) continue
    const observation = await observations.record({
      topologyId,
      sourceId,
      capturedAt: Date.now(),
      status: 'ok',
      source: kept,
    })
    if (observation.contributionChanged) changed = true
  }
  return changed
}

/** The topologies a source that reads devices is attached to. */
export function topologiesWithReadings(): string[] {
  const rows = getDatabase()
    .query(
      `SELECT DISTINCT tds.topology_id, ds.type FROM topology_data_sources tds
         JOIN data_sources ds ON ds.id = tds.data_source_id
        WHERE tds.purpose = 'topology'`,
    )
    .all() as Array<{ topology_id: string; type: string }>
  return [...new Set(rows.filter((r) => readsDevices(r.type)).map((r) => r.topology_id))]
}

/**
 * Take every reading out of the topology: the contributions of the sources that read its
 * devices. The credentials and which devices they read are kept; the devices go back to waiting
 * for their first read.
 */
export function clearReadings(topologyId: string, observations: ObservationsService): number {
  let deleted = 0
  for (const sourceId of deviceReadSourceIds(topologyId)) {
    deleted += observations.deleteForSource(topologyId, sourceId)
  }
  forgetReadStatus(topologyId)
  return deleted
}

/**
 * The devices go back to waiting for their first read: how their last read went is forgotten.
 * For when the readings themselves are taken out (cleared, or their source detached), so the
 * Devices screen does not go on saying a device is read while nothing of it is drawn.
 */
export function forgetReadStatus(topologyId: string): void {
  getDatabase()
    .query(
      `UPDATE device_access SET last_read_at = NULL, last_status = NULL, last_error = NULL,
              updated_at = ? WHERE topology_id = ?`,
    )
    .run(timestamp(), topologyId)
}

/**
 * Whether a node of a device-read source's snapshot is a device it read that may still be read. The node
 * is known by the entity the registry gave it, followed through merges to the device the drawing
 * shows; that device's own access row decides, as it decides what a read reads
 * (`resolveReadTargets`). A row left on an entity merged away does not count. A node just read is
 * known by the device it was read for (`readFor`); a node neither knows stays.
 */
export function readableOf(
  topologyId: string,
  sourceId: string,
  readFor: ReadonlyMap<string, string> = new Map(),
): (nodeId: string) => boolean {
  const db = getDatabase()
  const readable = new Set(
    (
      db
        .query(
          `SELECT da.entity_id FROM device_access da
             JOIN topology_credential tc
               ON tc.topology_id = da.topology_id AND tc.credential_id = da.credential_id
            WHERE da.topology_id = ? AND da.enabled = 1`,
        )
        .all(topologyId) as Array<{ entity_id: string }>
    ).map((r) => r.entity_id),
  )
  const resolve = (id: string) => resolveEntityAlias(asEntityId(id), db)
  const entityOf = new Map(
    (
      db
        .query(
          `SELECT local_id, entity_id FROM entity_element
            WHERE topology_id = ? AND source_id = ? AND kind = 'node'`,
        )
        .all(topologyId, sourceId) as Array<{ local_id: string; entity_id: string }>
    ).map((r) => [r.local_id, resolve(r.entity_id)] as const),
  )
  return (nodeId) => {
    const entity = readFor.get(nodeId) ?? entityOf.get(nodeId)
    return entity === undefined || readable.has(entity)
  }
}

/**
 * The snapshot without the devices that may not be read (their nodes and the links that end at
 * them) and without the neighbours (named over LLDP, never read) that no link left reaches.
 */
export function keepReadable(
  snapshot: SourceNetwork,
  readable: (nodeId: string) => boolean,
): SourceNetwork {
  const read = (id: string) => snapshot.observation?.nodes?.[id]?.metadata?.['readVia'] === 'snmp'
  const dropped = new Set(
    snapshot.network.nodes.filter((n) => read(n.id) && !readable(n.id)).map((n) => n.id),
  )
  const links = snapshot.network.links.filter((l) => !nodeEnds(l).some((id) => dropped.has(id)))
  const reached = new Set(links.flatMap(nodeEnds))
  // A neighbour is only ever named by a link: one no link reaches any more (its device was read
  // again and no longer names it, or was taken out) goes with it.
  const nodes = snapshot.network.nodes.filter((n) =>
    read(n.id) ? !dropped.has(n.id) : reached.has(n.id),
  )
  if (
    nodes.length === snapshot.network.nodes.length &&
    links.length === snapshot.network.links.length
  )
    return snapshot
  const nodeIds = new Set(nodes.map((n) => n.id))
  const linkIds = new Set(links.flatMap((l) => (l.id ? [l.id] : [])))
  const drawingNodes = pick(snapshot.drawing?.nodes, (id) => nodeIds.has(id))
  const drawingLinks = pick(snapshot.drawing?.links, (id) => linkIds.has(id))
  const hasDrawing = Object.keys(drawingNodes).length > 0 || Object.keys(drawingLinks).length > 0
  return {
    network: { nodes, links },
    observation: {
      nodes: pick(snapshot.observation?.nodes, (id) => nodeIds.has(id)),
      links: pick(snapshot.observation?.links, (id) => linkIds.has(id)),
    },
    ...(hasDrawing ? { drawing: { nodes: drawingNodes, links: drawingLinks } } : {}),
  }
}

/** The entries of a layer record whose key is kept. */
function pick<T>(
  record: Readonly<Record<string, T>> | undefined,
  keep: (key: string) => boolean,
): Record<string, T> {
  const out: Record<string, T> = {}
  for (const [key, value] of Object.entries(record ?? {})) {
    if (keep(key)) out[key] = value
  }
  return out
}

/** The ids of a link's node ends. */
function nodeEnds(link: inputModel.Link): string[] {
  return link.endpoints.flatMap((end) => ('node' in end ? [end.node] : []))
}

/**
 * Replace the devices that answered in the prior snapshot, keeping every other device the
 * deep-read has ever learned. A device's prior links are replaced only when its LLDP table was
 * read. Each node's and link's observation and drawing entries follow it.
 */
export function mergeReadIntoSnapshot(
  prev: SourceNetwork | null,
  fresh: SourceNetwork,
  linksRead: ReadonlySet<string>,
): SourceNetwork {
  if (!prev) return fresh
  const answeredIps = new Set(fresh.network.nodes.flatMap((n) => (n.address ? [n.address] : [])))
  const freshNodeIds = new Set(fresh.network.nodes.map((n) => n.id))
  const freshLinkIds = new Set(fresh.network.links.flatMap((l) => (l.id ? [l.id] : [])))
  // Keep prior nodes that were neither re-read (by address) nor re-emitted (by id).
  const keptNodes = prev.network.nodes.filter(
    (n) => !(n.address && answeredIps.has(n.address)) && !freshNodeIds.has(n.id),
  )
  const keptNodeIds = new Set([...keptNodes.map((n) => n.id), ...freshNodeIds])
  // Keep prior links between surviving nodes that no device with a fresh LLDP table ends.
  const keptLinks = prev.network.links.filter(
    (l) =>
      !(l.id && freshLinkIds.has(l.id)) &&
      nodeEnds(l).every((id) => keptNodeIds.has(id) && !linksRead.has(id)),
  )
  const keepNode = (id: string) => !freshNodeIds.has(id) && keptNodes.some((n) => n.id === id)
  const keepLink = (id: string) => keptLinks.some((l) => l.id === id)

  const mergeNodes = <T>(
    prior: Readonly<Record<string, T>> | undefined,
    read: Readonly<Record<string, T>> | undefined,
  ): Record<string, T> => ({ ...pick(prior, keepNode), ...read })
  const mergeLinks = <T>(
    prior: Readonly<Record<string, T>> | undefined,
    read: Readonly<Record<string, T>> | undefined,
  ): Record<string, T> => ({ ...pick(prior, keepLink), ...read })

  const drawingNodes = mergeNodes(prev.drawing?.nodes, fresh.drawing?.nodes)
  const drawingLinks = mergeLinks(prev.drawing?.links, fresh.drawing?.links)
  const hasDrawing = Object.keys(drawingNodes).length > 0 || Object.keys(drawingLinks).length > 0
  return {
    network: {
      nodes: [...keptNodes, ...fresh.network.nodes],
      links: [...keptLinks, ...fresh.network.links],
    },
    observation: {
      nodes: mergeNodes(prev.observation?.nodes, fresh.observation?.nodes),
      links: mergeLinks(prev.observation?.links, fresh.observation?.links),
    },
    ...(hasDrawing ? { drawing: { nodes: drawingNodes, links: drawingLinks } } : {}),
  }
}
