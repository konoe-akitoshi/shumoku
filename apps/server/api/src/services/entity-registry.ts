// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Entity Registry - adopt-or-mint and entityId stamping.
 *
 * Key classes and matching rules (§570 hardening):
 *
 * Node key classes (descending strength):
 *   STRONG:  chassisId, vendorId:* (per-namespace source primary keys), manual:*
 *   MUTABLE: address, sysName, mac  (singleton-replaced per source)
 *
 * `mac` on a NODE is the device's own hardware address (its chassis or
 * management address) — distinct from `mac` on a PORT, which is that one
 * interface's. It is MUTABLE rather than STRONG deliberately: sources disagree
 * about *which* of a device's addresses to report (one gives the LLDP chassis
 * MAC, another the management interface it answered ARP with), and a STRONG
 * mismatch vetoes the candidate outright, which would split a device that
 * address alone would have matched. As MUTABLE it can pull two views of one
 * device together without ever forcing them apart.
 *
 * Port key classes (descending strength):
 *   PRIMARY:     name (the port's name), manual:* (fallback — never gathered any more: every
 *                port has a name)
 *   SECONDARY:   mac
 *   LAST_RESORT: ifIndex — rows older than the move of identity into the configuration; no
 *                longer gathered, since a port always has its name
 *
 * Staged lookup with STRONG-key veto:
 *   1. Query each class descending; stop at first class with candidates.
 *   2. VETO: candidate and observation both carry the same STRONG key namespace
 *      (chassisId, vendorId:<ns>) with different values -> reject.
 *   3. MUTABLE mutual-consistency: a sysName present on BOTH sides must agree
 *      (sysName is the device-identity arbiter; address conflicts are NOT grounds
 *      for rejection — an IP swap is legitimate and handled by replacement).
 *   4. All vetoed -> continue; nothing left -> mint.
 *
 * Merge guard: auto-merge ONLY when the observation shows every candidate is its device: it
 * shares a merge-strong key with it (node: STRONG class; port: name/manual:* — never mac or
 * ifIndex alone), OR agrees with it on >=2 independent keys (a node's address, sysName and MAC
 * are each one; a port's keys count by class), OR holds the address the device answered on when
 * it was read from itself (`NodeObservation.answeredAt`: the device's own claim, so one key is
 * enough). Otherwise adopt the best
 * candidate (highest class, tie -> oldest) WITHOUT merging and console.warn
 * a structured `[Registry] ambiguous match` line for deferred review.
 *
 * Singleton-key replacement: address/sysName/mac per node are per-source singletons — on adopt
 * AND mint the source's stale rows (or legacy source_id = '' rows) are deleted before insert;
 * other sources' rows survive. a port's name is PRIMARY but NOT singleton: replacing it would
 * re-key the port.
 *
 * Where the keys come from: the attributes a device is recognized by are configuration, and each
 * row is named by the field it comes from (a node's `address`, `chassisId`, `sysName`, `mac`; a
 * port's `name` and `mac`). A source's own ids ride in its observation (`vendorIds` →
 * `vendorId:<ns>`, as the contribution store names them). Migration 042 renamed the rows stored
 * under the old names (`mgmtIp`, `ifName`, `vendor:<ns>`).
 *
 * parent_id sentinel: entity_identity_key.parent_id uses '' (empty string)
 * for node and link entities; port entities use the parent node entity id.
 *
 * See apps/server/docs/design/topology-foundation-entity-registry.md §2.
 */

import { randomBytes } from 'node:crypto'
import type { inputModel } from '@shumoku/core'
import { addressKey, type DeviceKeys, type PortKeys, segmentAddressesOf } from '@shumoku/plugin-sdk'
import { timestamp } from '../db/index.js'
import type { Database } from '../db/sqlite.js'
import { asEntityId, type EntityId, type ObservationLayer } from '../observation/types.js'
import { buildNetwork } from './contribution-store.js'

// ---------------------------------------------------------------------------
// ULID generator (synchronous - safe to call inside SQLite transactions)
// ---------------------------------------------------------------------------

const BASE32_CHARS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'

/**
 * Generate a ULID (Universally Unique Lexicographically Sortable Identifier).
 * Uses crypto.randomBytes so it is safe to call within a DB transaction.
 * Exported for testability (§570: ULID unit tests).
 * Trust boundary: this is the ONE place entity ids are minted — returns EntityId.
 */
export function generateUlid(): EntityId {
  const t = Date.now()
  // Time part: 48-bit timestamp encoded as 10 Crockford base32 chars
  const timeChars: string[] = new Array(10)
  let ts = t
  for (let i = 9; i >= 0; i--) {
    timeChars[i] = BASE32_CHARS[ts % 32] ?? '0'
    ts = Math.floor(ts / 32)
  }
  // Random part: 80 bits => 16 Crockford base32 chars
  const rand = randomBytes(10)
  let r = 0n
  for (const byte of rand) r = (r << 8n) | BigInt(byte)
  const randChars: string[] = new Array(16)
  for (let i = 15; i >= 0; i--) {
    randChars[i] = BASE32_CHARS[Number(r & 31n)] ?? '0'
    r >>= 5n
  }
  return asEntityId(timeChars.join('') + randChars.join(''))
}

// ---------------------------------------------------------------------------
// Key normalisation
// ---------------------------------------------------------------------------

/** Normalise an identity key value for storage and lookup. */
function normalizeKeyValue(key: string, value: string): string {
  const trimmed = value.trim()
  switch (key) {
    case 'address':
    case 'mac':
    case 'sysName':
      return trimmed.toLowerCase()
    default:
      return trimmed
  }
}

// ---------------------------------------------------------------------------
// Key class definitions
// ---------------------------------------------------------------------------

const NODE_KEY_CLASS = {
  STRONG: 'strong',
  MUTABLE: 'mutable',
} as const
type NodeKeyClass = (typeof NODE_KEY_CLASS)[keyof typeof NODE_KEY_CLASS]

const PORT_KEY_CLASS = {
  PRIMARY: 'primary',
  SECONDARY: 'secondary',
  LAST_RESORT: 'last_resort',
} as const
type PortKeyClass = (typeof PORT_KEY_CLASS)[keyof typeof PORT_KEY_CLASS]

function nodeKeyClass(key: string): NodeKeyClass {
  if (key === 'address' || key === 'sysName' || key === 'mac') return NODE_KEY_CLASS.MUTABLE
  return NODE_KEY_CLASS.STRONG
}

function portKeyClass(key: string): PortKeyClass {
  if (key === 'name') return PORT_KEY_CLASS.PRIMARY
  if (key === 'mac') return PORT_KEY_CLASS.SECONDARY
  return PORT_KEY_CLASS.LAST_RESORT
}

/** SINGLETON keys: per-source value is replaced (not accumulated) on adopt. */
const SINGLETON_NODE_KEYS = new Set(['address', 'sysName', 'mac'])
// a port's name is PRIMARY but NOT singleton - replacing it re-keys the port. No port key is a
// singleton: a port's name and MAC are what it is recognized by.
const SINGLETON_PORT_KEYS = new Set<string>()

// ---------------------------------------------------------------------------
// Identity key gathering
// ---------------------------------------------------------------------------

interface IdentityKey {
  key: string
  value: string
  /**
   * The address the device answered on when the source read it from the device itself
   * (`NodeObservation.answeredAt`). Not stored apart: it is an address like any other, but in
   * this observation it is the device's own claim, which is evidence enough to merge.
   */
  answered?: true
}

/**
 * Gather node identity keys in priority order:
 * chassisId > vendorIds > address(es) > mac > sysName.
 * Falls back to `manual:<sourceId>` when the node has nothing it is recognized by.
 *
 * The keys are the node's device attributes from its configuration (`address`, the addresses
 * it holds in segments, `chassisId`, `sysName`, `mac`) and its source's own ids
 * (`observation.vendorIds`). `mac` belongs here because it is often the ONLY thing two sources
 * share: a wireless controller reports the switches its APs uplink into by chassis MAC and
 * nothing else, while a subnet sweep finds that same switch by address and reads its MAC out of
 * the ARP cache. Leaving it out let both sides store the same address and still mint separate
 * entities for one device.
 */
function gatherNodeKeys(
  keys: DeviceKeys & { answeredAt?: string | undefined },
  sourceId: string,
  nodeId: string,
): IdentityKey[] {
  const out: IdentityKey[] = []
  if (keys.chassisId) {
    out.push({ key: 'chassisId', value: normalizeKeyValue('chassisId', keys.chassisId) })
  }
  for (const [ns, v] of Object.entries(keys.vendorIds ?? {})) {
    out.push({ key: `vendorId:${ns}`, value: normalizeKeyValue(`vendorId:${ns}`, v) })
  }
  const addresses = new Set(
    [keys.address, ...(keys.addresses ?? [])].flatMap((a) => (a ? [addressKey(a)] : [])),
  )
  const answered = keys.answeredAt ? addressKey(keys.answeredAt) : undefined
  for (const address of addresses) {
    out.push({
      key: 'address',
      value: normalizeKeyValue('address', address),
      ...(address === answered && { answered: true as const }),
    })
  }
  if (keys.mac) {
    out.push({ key: 'mac', value: normalizeKeyValue('mac', keys.mac) })
  }
  if (keys.sysName) {
    out.push({ key: 'sysName', value: normalizeKeyValue('sysName', keys.sysName) })
  }
  if (out.length === 0) {
    out.push({ key: `manual:${sourceId}`, value: nodeId })
  }
  return out
}

/**
 * Gather port identity keys in priority order: name (the port's name) > mac. Every port has a
 * name, so the `manual:<sourceId>` fallback only guards a blank one.
 */
function gatherPortKeys(
  port: PortKeys,
  sourceId: string,
  macUses?: ReadonlyMap<string, number>,
): IdentityKey[] {
  const keys: IdentityKey[] = []
  if (port.name) {
    keys.push({ key: 'name', value: normalizeKeyValue('name', port.name) })
  }
  // A MAC several of the device's ports report names the device, not a port.
  if (port.mac && (macUses?.get(normalizeKeyValue('mac', port.mac)) ?? 1) === 1) {
    keys.push({ key: 'mac', value: normalizeKeyValue('mac', port.mac) })
  }
  if (keys.length === 0) {
    keys.push({ key: `manual:${sourceId}`, value: port.name })
  }
  return keys
}

// ---------------------------------------------------------------------------
// Alias resolution
// ---------------------------------------------------------------------------

/**
 * Follow the alias chain for an entity id. Caps at depth 8 to prevent loops.
 *
 * Exported as {@link resolveEntityAlias} so reference tables keyed by entity id
 * (the metrics mapping in particular) can follow a merge.
 */
export function resolveEntityAlias(entityId: EntityId, db: Database): EntityId {
  return resolveAlias(entityId, db)
}

function resolveAlias(entityId: EntityId, db: Database, depth = 0): EntityId {
  if (depth >= 8) return entityId
  const row = db
    .query<{ new_id: string }, [string]>('SELECT new_id FROM entity_alias WHERE old_id = ?')
    .get(entityId)
  if (!row) return entityId
  return resolveAlias(asEntityId(row.new_id), db, depth + 1)
}

// ---------------------------------------------------------------------------
// Candidate entity enrichment
// ---------------------------------------------------------------------------

/**
 * Only the rows of a source that still contributes to the topology take part in a lookup: legacy
 * rows (`source_id = ''`) and those whose source has a `contribution_source` row there (the
 * project's own included). Detaching a source cascades its contribution away, so the keys it
 * wrote stop matching at once, while the rows stay, so a re-attached source adopts its old
 * entities again and the metrics mappings bound to them hold. Without this, a detached source's
 * stale keys keep pulling a new source's devices into old entities.
 */
const LIVE_KEY = `(source_id = '' OR source_id IN (
  SELECT cs.source_id FROM contribution_source cs WHERE cs.topology_id = entity_identity_key.topology_id
))`

interface EntityKeyRow {
  key: string
  value: string
}

/** Load the identity keys stored for an entity by the sources that still contribute. */
function loadEntityKeys(
  topologyId: string,
  kind: string,
  parentId: string,
  entityId: EntityId,
  db: Database,
): Map<string, string[]> {
  const rows = db
    .query<EntityKeyRow, [string, string, string, string]>(
      `SELECT key, value FROM entity_identity_key
       WHERE topology_id = ? AND kind = ? AND parent_id = ? AND entity_id = ? AND ${LIVE_KEY}`,
    )
    .all(topologyId, kind, parentId, entityId)
  const map = new Map<string, string[]>()
  for (const { key, value } of rows) {
    const existing = map.get(key)
    if (existing) {
      existing.push(value)
    } else {
      map.set(key, [value])
    }
  }
  return map
}

// ---------------------------------------------------------------------------
// Veto logic
// ---------------------------------------------------------------------------

function strongKeyNamespace(key: string): string | undefined {
  if (key === 'chassisId') return 'chassisId'
  if (key.startsWith('vendorId:')) return key
  return undefined
}

/**
 * Apply the STRONG-key VETO rule.
 *
 * For each STRONG key namespace where BOTH the candidate entity and the observation
 * carry a value: if the candidate's value disagrees with the observation's value
 * -> the candidate is vetoed (return true).
 */
function isVetoed(obsKeys: IdentityKey[], entityKeys: Map<string, string[]>): boolean {
  for (const { key, value } of obsKeys) {
    const ns = strongKeyNamespace(key)
    if (!ns) continue
    const entityValues = entityKeys.get(key)
    if (!entityValues || entityValues.length === 0) continue
    if (!entityValues.includes(value)) return true
  }
  return false
}

/**
 * Apply the MUTABLE-class MUTUAL-CONSISTENCY rule.
 *
 * sysName is the device-identity arbiter: if both the observation and the
 * candidate carry a sysName and they conflict, the candidate is rejected.
 * address differences are NOT grounds for rejection here — they are handled by
 * singleton-key replacement after adoption (an IP swap is a legitimate event).
 */
function failsMutualConsistency(
  obsKeys: IdentityKey[],
  entityKeys: Map<string, string[]>,
): boolean {
  const obsSysName = obsKeys.find((k) => k.key === 'sysName')
  if (!obsSysName) return false
  const entitySysNames = entityKeys.get('sysName')
  if (!entitySysNames || entitySysNames.length === 0) return false
  return !entitySysNames.includes(obsSysName.value)
}

// ---------------------------------------------------------------------------
// Staged lookup helpers
// ---------------------------------------------------------------------------

/**
 * How many independent pieces of evidence a candidate shares with the observation. A node's keys
 * are each their own evidence: its address, the name it gives itself and its MAC are set and
 * found apart from one another, so a device that agrees on its address AND its sysName is two
 * agreements, though both keys are MUTABLE. (Counting by class made it one, so two entities minted
 * for one device, one by address and name, another by address, never came together however
 * much later evidence they shared.) A port's keys count by class.
 */
function countSharedKeyClasses(
  obsKeys: IdentityKey[],
  entityKeys: Map<string, string[]>,
  kind: 'node' | 'port',
): number {
  const matched = new Set<string>()
  for (const { key, value } of obsKeys) {
    const entityValues = entityKeys.get(key)
    if (!entityValues?.includes(value)) continue
    matched.add(kind === 'node' ? key : portKeyClass(key))
  }
  return matched.size
}

/**
 * Merge-guard "strong" test, kind-aware:
 *   node: STRONG class keys (chassisId, vendorId:*, manual:*)
 *   port: name (PRIMARY) or manual:* — mac (SECONDARY) and ifIndex (LAST_RESORT)
 *         are deliberately NOT strong here, so a mac-only or ifIndex-only
 *         multi-match can never auto-merge (spec: ifIndex must never trigger a merge).
 */
function isMergeStrongKey(key: string, kind: 'node' | 'port'): boolean {
  if (kind === 'node') return nodeKeyClass(key) === NODE_KEY_CLASS.STRONG
  return key === 'name' || key.startsWith('manual:')
}

function sharesStrongKey(
  obsKeys: IdentityKey[],
  entityKeys: Map<string, string[]>,
  kind: 'node' | 'port',
): boolean {
  for (const { key, value } of obsKeys) {
    if (!isMergeStrongKey(key, kind)) continue
    const entityValues = entityKeys.get(key)
    if (entityValues?.includes(value)) return true
  }
  return false
}

/**
 * Whether the candidate holds the address the observed device answered on. The device was read
 * there and named itself (its chassis, its name): that is its own claim to the address, not two
 * records that happen to agree, so one shared key is enough. A record that has only ever known
 * the device by its address (an inventory, a monitor) can share nothing else with it.
 */
function holdsAnsweredAddress(obsKeys: IdentityKey[], entityKeys: Map<string, string[]>): boolean {
  return obsKeys.some(
    (k) => k.answered === true && (entityKeys.get(k.key)?.includes(k.value) ?? false),
  )
}

/**
 * Whether the observation shows a candidate is the device it saw: a strong key in common, two
 * independent keys, or the address the device answered on. A candidate that passes is the same
 * device as the observation, so candidates that all pass are one device.
 */
function isSameDevice(
  obsKeys: IdentityKey[],
  candidate: CandidateInfo,
  kind: 'node' | 'port',
): boolean {
  return (
    sharesStrongKey(obsKeys, candidate.entityKeys, kind) ||
    countSharedKeyClasses(obsKeys, candidate.entityKeys, kind) >= 2 ||
    (kind === 'node' && holdsAnsweredAddress(obsKeys, candidate.entityKeys))
  )
}

interface CandidateInfo {
  entityId: EntityId
  firstSeenAt: number
  entityKeys: Map<string, string[]>
  matchClass: NodeKeyClass | PortKeyClass
}

/**
 * Query entities matching any of the given keys (flat OR), counting only the keys of sources
 * that still contribute. Returns resolved unique ids.
 */
function queryCandidates(
  topologyId: string,
  kind: string,
  parentId: string,
  keys: IdentityKey[],
  db: Database,
): Array<{ entityId: EntityId; firstSeenAt: number }> {
  if (keys.length === 0) return []
  const conditions = keys.map(() => '(key = ? AND value = ?)').join(' OR ')
  const params: (string | number)[] = [
    topologyId,
    kind,
    parentId,
    ...keys.flatMap((k) => [k.key, k.value]),
  ]
  const rows = db
    .query<{ entity_id: string }, (string | number)[]>(
      `SELECT DISTINCT entity_id FROM entity_identity_key
       WHERE topology_id = ? AND kind = ? AND parent_id = ?
       AND (${conditions}) AND ${LIVE_KEY}`,
    )
    .all(...params)

  const resolvedIds = new Set<EntityId>()
  for (const { entity_id } of rows) {
    // Trust boundary: DB read — entity_id values are ULIDs minted by generateUlid()
    resolvedIds.add(resolveAlias(asEntityId(entity_id), db))
  }
  if (resolvedIds.size === 0) return []

  const placeholders = [...resolvedIds].map(() => '?').join(', ')
  const entities = db
    .query<{ id: string; first_seen_at: number }, string[]>(
      `SELECT id, first_seen_at FROM entity_registry
       WHERE id IN (${placeholders})
       ORDER BY first_seen_at ASC, id ASC`,
    )
    .all(...[...resolvedIds])
  // Trust boundary: DB read — id values are ULIDs minted by generateUlid()
  return entities.map((e) => ({ entityId: asEntityId(e.id), firstSeenAt: e.first_seen_at }))
}

function queryAndVetoCandidates(
  topologyId: string,
  kind: string,
  parentId: string,
  classKeys: IdentityKey[],
  obsKeys: IdentityKey[],
  entityKind: 'node' | 'port',
  matchClass: NodeKeyClass | PortKeyClass,
  db: Database,
): CandidateInfo[] {
  const raw = queryCandidates(topologyId, kind, parentId, classKeys, db)
  const result: CandidateInfo[] = []
  for (const candidate of raw) {
    const eKeys = loadEntityKeys(topologyId, kind, parentId, candidate.entityId, db)
    if (isVetoed(obsKeys, eKeys)) continue
    if (entityKind === 'node' && matchClass === NODE_KEY_CLASS.MUTABLE) {
      if (failsMutualConsistency(obsKeys, eKeys)) continue
    }
    result.push({ ...candidate, entityKeys: eKeys, matchClass })
  }
  return result
}

function stagedLookupNode(
  topologyId: string,
  parentId: string,
  obsKeys: IdentityKey[],
  db: Database,
): CandidateInfo[] {
  const strongObs = obsKeys.filter((k) => nodeKeyClass(k.key) === NODE_KEY_CLASS.STRONG)
  const mutableObs = obsKeys.filter((k) => nodeKeyClass(k.key) === NODE_KEY_CLASS.MUTABLE)

  if (strongObs.length > 0) {
    const candidates = queryAndVetoCandidates(
      topologyId,
      'node',
      parentId,
      strongObs,
      obsKeys,
      'node',
      NODE_KEY_CLASS.STRONG,
      db,
    )
    if (candidates.length > 0) {
      // An entity the strong key does not reach but that agrees with the observation on two
      // independent keys (its address and its sysName), or that holds the address the device
      // answered on, is the same device, minted apart (one source had not yet come, or had left;
      // or knew the device only by its address). Folding it in here lets the merge guard join
      // them; stopping at the strong stage left it a second node for the one device forever.
      const strongIds = new Set(candidates.map((c) => c.entityId))
      const alike =
        mutableObs.length === 0
          ? []
          : queryAndVetoCandidates(
              topologyId,
              'node',
              parentId,
              mutableObs,
              obsKeys,
              'node',
              NODE_KEY_CLASS.MUTABLE,
              db,
            ).filter(
              (c) =>
                !strongIds.has(c.entityId) &&
                (countSharedKeyClasses(obsKeys, c.entityKeys, 'node') >= 2 ||
                  holdsAnsweredAddress(obsKeys, c.entityKeys)),
            )
      return [...candidates, ...alike]
    }
  }

  if (mutableObs.length > 0) {
    const candidates = queryAndVetoCandidates(
      topologyId,
      'node',
      parentId,
      mutableObs,
      obsKeys,
      'node',
      NODE_KEY_CLASS.MUTABLE,
      db,
    )
    if (candidates.length > 0) return candidates
  }

  return []
}

function stagedLookupPort(
  topologyId: string,
  parentId: string,
  obsKeys: IdentityKey[],
  db: Database,
): CandidateInfo[] {
  const hasName = obsKeys.some((k) => k.key === 'name')
  const hasMac = obsKeys.some((k) => k.key === 'mac')
  const primaryObs = obsKeys.filter((k) => k.key === 'name')
  const secondaryObs = obsKeys.filter((k) => k.key === 'mac')
  const lastResortObs = !hasName && !hasMac ? obsKeys.filter((k) => k.key === 'ifIndex') : []

  if (primaryObs.length > 0) {
    const candidates = queryAndVetoCandidates(
      topologyId,
      'port',
      parentId,
      primaryObs,
      obsKeys,
      'port',
      PORT_KEY_CLASS.PRIMARY,
      db,
    )
    if (candidates.length > 0) return candidates
  }

  if (secondaryObs.length > 0) {
    const candidates = queryAndVetoCandidates(
      topologyId,
      'port',
      parentId,
      secondaryObs,
      obsKeys,
      'port',
      PORT_KEY_CLASS.SECONDARY,
      db,
    )
    if (candidates.length > 0) return candidates
  }

  if (lastResortObs.length > 0) {
    const candidates = queryAndVetoCandidates(
      topologyId,
      'port',
      parentId,
      lastResortObs,
      obsKeys,
      'port',
      PORT_KEY_CLASS.LAST_RESORT,
      db,
    )
    if (candidates.length > 0) return candidates
  }

  // manual:* fallback — only ever gathered when the port has no network identity
  // at all, so it never coexists with the classes above. Without this stage an
  // identity-less port would mint a fresh entity on every sync.
  const manualObs = obsKeys.filter((k) => k.key.startsWith('manual:'))
  if (manualObs.length > 0) {
    const candidates = queryAndVetoCandidates(
      topologyId,
      'port',
      parentId,
      manualObs,
      obsKeys,
      'port',
      PORT_KEY_CLASS.PRIMARY,
      db,
    )
    if (candidates.length > 0) return candidates
  }

  return []
}

function flatLookupCandidates(
  topologyId: string,
  kind: string,
  parentId: string,
  keys: IdentityKey[],
  db: Database,
): CandidateInfo[] {
  const raw = queryCandidates(topologyId, kind, parentId, keys, db)
  return raw.map((r) => ({
    ...r,
    entityKeys: new Map<string, string[]>(),
    matchClass: NODE_KEY_CLASS.STRONG as NodeKeyClass,
  }))
}

// ---------------------------------------------------------------------------
// Singleton-key replacement
// ---------------------------------------------------------------------------

/**
 * Per-source singleton-key replacement. For each SINGLETON key the source
 * reports, the source's view is "this entity, this value, nothing else":
 *   1. stale values for the SAME entity from this source are deleted
 *      (address changed on the device);
 *   2. the SAME (key, value) held by a DIFFERENT entity from this source is
 *      released (an IP moved between devices — this is what kills the stale-IP
 *      magnet: the decommissioned entity loses the key the moment the source
 *      sees the value elsewhere).
 * Legacy rows (source_id = '', pre-migration-029) are treated as belonging to
 * whichever source claims them first — otherwise a pre-existing stale magnet
 * would survive the hardening forever. Rows written by OTHER sources are never
 * touched, so dual-homed multi-source truth is preserved.
 *
 * Called on BOTH adopt and mint: in the IP-reuse case the observation mints a
 * new entity, and the new entity is now the source's owner of that address.
 */
function replaceSingletonKeys(
  topologyId: string,
  entityId: EntityId,
  kind: string,
  parentId: string,
  keys: IdentityKey[],
  sourceId: string,
  singletonSet: Set<string>,
  db: Database,
): void {
  if (!sourceId) return
  for (const { key, value } of keys) {
    if (!singletonSet.has(key)) continue
    // Delete stale values for this entity from this source or the legacy sentinel.
    db.query(
      `DELETE FROM entity_identity_key
       WHERE topology_id = ? AND entity_id = ? AND kind = ? AND parent_id = ?
         AND key = ? AND source_id IN (?, '') AND value != ?`,
    ).run(topologyId, entityId, kind, parentId, key, sourceId, value)
    // Release the same (key, value) from any OTHER entity (this source or legacy)
    // so the unique index allows us to claim it for this entity (IP moves, etc.).
    db.query(
      `DELETE FROM entity_identity_key
       WHERE topology_id = ? AND entity_id != ? AND kind = ? AND parent_id = ?
         AND key = ? AND value = ? AND source_id IN (?, '')`,
    ).run(topologyId, entityId, kind, parentId, key, value, sourceId)
  }
}

function insertIdentityKeys(
  topologyId: string,
  entityId: EntityId,
  kind: string,
  parentId: string,
  keys: IdentityKey[],
  sourceId: string,
  db: Database,
): void {
  for (const { key, value } of keys) {
    db.query(
      `INSERT OR IGNORE INTO entity_identity_key
         (topology_id, entity_id, kind, parent_id, key, value, source_id)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(topologyId, entityId, kind, parentId, key, value, sourceId)
  }
}

/**
 * How a merged device is read over SNMP (its `device_access` row: the credential and how the last
 * read went) goes with it to the entity it merged into. The row is keyed by entity id and written
 * by the id the drawing shows, which is the survivor's; left on the absorbed id, the device would
 * lose its credential and its read state the moment it merged. The survivor's own row is kept,
 * unless it holds no credential while the absorbed one does (a trial that found nothing on another
 * of the device's addresses) and no one has excluded the device: then the credential that reads
 * the device wins.
 */
function carryDeviceAccess(from: EntityId, to: EntityId, db: Database): void {
  db.query(
    `DELETE FROM device_access
      WHERE entity_id = ? AND credential_id IS NULL AND enabled = 1
        AND EXISTS (SELECT 1 FROM device_access WHERE entity_id = ? AND credential_id IS NOT NULL)`,
  ).run(to, from)
  db.query(
    `UPDATE device_access SET entity_id = ?
      WHERE entity_id = ? AND NOT EXISTS (SELECT 1 FROM device_access WHERE entity_id = ?)`,
  ).run(to, from, to)
}

// ---------------------------------------------------------------------------
// Core adopt-or-mint
// ---------------------------------------------------------------------------

function adoptOrMintEntity(
  topologyId: string,
  kind: string,
  parentId: string,
  entityParentId: string | null,
  keys: IdentityKey[],
  sourceId: string,
  singletonKeys: Set<string>,
  now: number,
  db: Database,
  entityKind: 'node' | 'port' | 'link',
): EntityId {
  const candidates =
    entityKind === 'link'
      ? flatLookupCandidates(topologyId, kind, parentId, keys, db)
      : entityKind === 'node'
        ? stagedLookupNode(topologyId, parentId, keys, db)
        : stagedLookupPort(topologyId, parentId, keys, db)

  if (candidates.length === 0) {
    const entityId = generateUlid()
    db.query(
      `INSERT INTO entity_registry
         (id, topology_id, kind, parent_id, status, first_seen_at, last_seen_at)
       VALUES (?, ?, ?, ?, 'active', ?, ?)`,
    ).run(entityId, topologyId, kind, entityParentId, now, now)
    // Mint claims singleton keys too: after an IP reuse the vetoed old entity
    // must lose the source's address row, or it stays a stale magnet.
    replaceSingletonKeys(topologyId, entityId, kind, parentId, keys, sourceId, singletonKeys, db)
    insertIdentityKeys(topologyId, entityId, kind, parentId, keys, sourceId, db)
    return entityId
  }

  if (candidates.length === 1) {
    const candidate = candidates[0]
    if (!candidate) return generateUlid()
    const entityId = candidate.entityId
    db.query(
      "UPDATE entity_registry SET last_seen_at = ?, status = 'active', retired_at = NULL WHERE id = ?",
    ).run(now, entityId)
    replaceSingletonKeys(topologyId, entityId, kind, parentId, keys, sourceId, singletonKeys, db)
    insertIdentityKeys(topologyId, entityId, kind, parentId, keys, sourceId, db)
    return entityId
  }

  // Multiple candidates: merge them only when the observation shows each is its device
  const guardKind = entityKind === 'port' ? 'port' : 'node'
  if (candidates.every((c) => isSameDevice(keys, c, guardKind))) {
    const sorted = [...candidates].sort(
      (a, b) => a.firstSeenAt - b.firstSeenAt || a.entityId.localeCompare(b.entityId),
    )
    const survivor = sorted[0]
    if (!survivor) return candidates[0]?.entityId ?? generateUlid()
    const survivorId = survivor.entityId
    for (const other of sorted.slice(1)) {
      db.query('INSERT OR IGNORE INTO entity_alias (old_id, new_id) VALUES (?, ?)').run(
        other.entityId,
        survivorId,
      )
      carryDeviceAccess(other.entityId, survivorId, db)
    }
    db.query(
      "UPDATE entity_registry SET last_seen_at = ?, status = 'active', retired_at = NULL WHERE id = ?",
    ).run(now, survivorId)
    replaceSingletonKeys(topologyId, survivorId, kind, parentId, keys, sourceId, singletonKeys, db)
    insertIdentityKeys(topologyId, survivorId, kind, parentId, keys, sourceId, db)
    return survivorId
  }

  // Ambiguous weak multi-match: adopt best, no merge, warn
  const best = candidates[0]
  if (!best) return generateUlid()
  const entityId = best.entityId
  const ambiguousIds = candidates.map((c) => c.entityId).join(', ')
  const matchedKeys = keys.map((k) => `${k.key}=${k.value}`).join(', ')
  console.warn(
    `[Registry] ambiguous match — topology=${topologyId} kind=${kind} keys=[${matchedKeys}] ` +
      `candidates=[${ambiguousIds}] — adopting ${entityId} (no merge; deferred review needed)`,
  )
  db.query(
    "UPDATE entity_registry SET last_seen_at = ?, status = 'active', retired_at = NULL WHERE id = ?",
  ).run(now, entityId)
  replaceSingletonKeys(topologyId, entityId, kind, parentId, keys, sourceId, singletonKeys, db)
  insertIdentityKeys(topologyId, entityId, kind, parentId, keys, sourceId, db)
  return entityId
}

/** How many of a node's ports report each MAC. */
function macUsesOf(ports: ReadonlyArray<{ mac?: string | undefined }>): Map<string, number> {
  const uses = new Map<string, number>()
  for (const port of ports) {
    if (!port.mac) continue
    const mac = normalizeKeyValue('mac', port.mac)
    uses.set(mac, (uses.get(mac) ?? 0) + 1)
  }
  return uses
}

/**
 * Every port of a node, as the registry keys it: the ports the configuration writes, the ports
 * the observation describes and the ports a link end names, each with its `mac` when written.
 */
export function portsOf(
  node: inputModel.Node,
  observed: NonNullable<ObservationLayer['nodes']>[string] | undefined,
  links: readonly inputModel.Link[],
): PortKeys[] {
  const written = new Map((node.ports ?? []).map((p) => [p.name, p]))
  const names = new Set([...written.keys(), ...Object.keys(observed?.ports ?? {})])
  for (const link of links) {
    for (const end of link.endpoints) {
      if ('node' in end && end.node === node.id && end.port) names.add(end.port)
    }
  }
  return [...names].map((name) => {
    const port = written.get(name)
    const ifIndex = observed?.ports?.[name]?.ifIndex
    return {
      name,
      ...(port?.mac && { mac: port.mac }),
      ...(ifIndex !== undefined && { ifIndex }),
    }
  })
}

/** Remove what `sourceId` said about a node that its latest observation no longer says. */
function dropUnreportedNodeKeys(
  topologyId: string,
  entityId: EntityId,
  keys: IdentityKey[],
  sourceId: string,
  db: Database,
): void {
  const reported = new Set(keys.map((k) => `${k.key}\0${k.value}`))
  const stored = db
    .query<{ key: string; value: string }, [string, string, string]>(
      `SELECT key, value FROM entity_identity_key
       WHERE topology_id = ? AND entity_id = ? AND kind = 'node' AND source_id IN (?, '')`,
    )
    .all(topologyId, entityId, sourceId)
  for (const { key, value } of stored) {
    if (reported.has(`${key}\0${value}`)) continue
    db.query(
      `DELETE FROM entity_identity_key
       WHERE topology_id = ? AND entity_id = ? AND kind = 'node' AND key = ? AND value = ?
         AND source_id IN (?, '')`,
    ).run(topologyId, entityId, key, value, sourceId)
  }
}

// ---------------------------------------------------------------------------
// Public API - adopt-or-mint for a whole graph
// ---------------------------------------------------------------------------

/**
 * The entity a link's end is recognized by: its port when the end names one, else its node. Most
 * lines to a device nobody wrote the port of (a camera, a PC) still have a known port at the switch
 * end; keying such a line by its node end gives it an entity, so what is bound to it (a metrics
 * mapping) is kept. A line whose ends both name ports keys exactly as before.
 */
function endEntityId(
  end: { node: string; port?: string },
  ports: ReadonlyMap<string, EntityId>,
  nodes: ReadonlyMap<string, EntityId>,
): EntityId | undefined {
  return end.port ? ports.get(`${end.node}:${end.port}`) : nodes.get(end.node)
}

/**
 * Adopt-or-mint entity_registry rows for every node, port, and link in a
 * source's contribution.  Must be called after `ingestGraph` on the same DB
 * connection.
 */
export function adoptOrMintForGraph(
  topologyId: string,
  sourceId: string,
  db: Database,
  now = timestamp(),
  options: { complete?: boolean } = {},
): number {
  const contribution = buildNetwork(topologyId, sourceId, db)
  if (!contribution) return now
  const { network, observation } = contribution
  const addresses = segmentAddressesOf(network)

  const nodeEntityIds = new Map<string, EntityId>()
  const nodeKeysByEntity = new Map<EntityId, IdentityKey[]>()
  for (const node of network.nodes) {
    const nodeAddresses = addresses.get(node.id)
    const nodeObs = observation?.nodes?.[node.id]
    const keys = gatherNodeKeys(
      {
        ...node,
        ...(nodeAddresses !== undefined ? { addresses: nodeAddresses } : {}),
        ...(nodeObs?.vendorIds !== undefined ? { vendorIds: nodeObs.vendorIds } : {}),
        ...(nodeObs?.answeredAt !== undefined ? { answeredAt: nodeObs.answeredAt } : {}),
      },
      sourceId,
      node.id,
    )
    const entityId = adoptOrMintEntity(
      topologyId,
      'node',
      '',
      null,
      keys,
      sourceId,
      SINGLETON_NODE_KEYS,
      now,
      db,
      'node',
    )
    nodeEntityIds.set(node.id, entityId)
    nodeKeysByEntity.set(entityId, [...(nodeKeysByEntity.get(entityId) ?? []), ...keys])
  }
  // Only a complete scan is evidence that a key the source used to report no longer holds.
  if (options.complete) {
    for (const [entityId, keys] of nodeKeysByEntity) {
      dropUnreportedNodeKeys(topologyId, entityId, keys, sourceId, db)
    }
  }

  const portEntityIds = new Map<string, EntityId>()
  for (const node of network.nodes) {
    const nodeEntityId = nodeEntityIds.get(node.id)
    if (!nodeEntityId) continue
    const ports = portsOf(node, observation?.nodes?.[node.id], network.links)
    const macUses = macUsesOf(ports)
    for (const port of ports) {
      const keys = gatherPortKeys(port, sourceId, macUses)
      const entityId = adoptOrMintEntity(
        topologyId,
        'port',
        nodeEntityId,
        nodeEntityId,
        keys,
        sourceId,
        SINGLETON_PORT_KEYS,
        now,
        db,
        'port',
      )
      portEntityIds.set(`${node.id}:${port.name}`, entityId)
    }
  }

  for (const link of network.links) {
    const [from, to] = link.endpoints
    // A link to a segment or a routing domain has no second port to key it by.
    if (!('node' in from) || !('node' in to)) continue
    const fromEnd = endEntityId(from, portEntityIds, nodeEntityIds)
    const toEnd = endEntityId(to, portEntityIds, nodeEntityIds)
    if (!fromEnd || !toEnd) continue
    const [pA, pB] = [fromEnd, toEnd].sort()
    const linkKey: IdentityKey[] = [{ key: 'endpoints', value: `${pA}|${pB}` }]
    adoptOrMintEntity(
      topologyId,
      'link',
      '',
      null,
      linkKey,
      sourceId,
      new Set<string>(),
      now,
      db,
      'link',
    )
  }

  // Persist registry verdicts to entity_element so resolve() can use them as
  // first-class cluster keys (registry-driven fold). Full replacement per
  // (topology_id, source_id): DELETE existing rows then INSERT current verdicts.
  db.query('DELETE FROM entity_element WHERE topology_id = ? AND source_id = ?').run(
    topologyId,
    sourceId,
  )

  const insertElement = db.prepare(
    'INSERT INTO entity_element (topology_id, source_id, kind, local_id, entity_id) VALUES (?, ?, ?, ?, ?)',
  )
  for (const [nodeLocalId, entityId] of nodeEntityIds) {
    insertElement.run(topologyId, sourceId, 'node', nodeLocalId, entityId)
  }
  for (const [compositeKey, entityId] of portEntityIds) {
    insertElement.run(topologyId, sourceId, 'port', compositeKey, entityId)
  }

  return now
}

// ---------------------------------------------------------------------------
// Public API - entity retirement
// ---------------------------------------------------------------------------

export const RETIRE_THRESHOLD_SYNCS = 3

export function retireStaleEntities(
  topologyId: string,
  sourceId: string,
  syncNow: number,
  db: Database,
): number {
  db.query(
    `INSERT OR REPLACE INTO entity_retire_counter (topology_id, source_id, entity_id, miss_count)
     SELECT ?, ?, er.id, 0
     FROM entity_registry er
     WHERE er.topology_id = ? AND er.status = 'active' AND er.last_seen_at >= ?`,
  ).run(topologyId, sourceId, topologyId, syncNow)

  db.query(
    `UPDATE entity_retire_counter
       SET miss_count = miss_count + 1
     WHERE topology_id = ? AND source_id = ?
       AND entity_id IN (
         SELECT er.id FROM entity_registry er
         WHERE er.topology_id = ? AND er.status = 'active' AND er.last_seen_at < ?
       )`,
  ).run(topologyId, sourceId, topologyId, syncNow)

  const result = db
    .query(
      `UPDATE entity_registry SET status = 'retired', retired_at = ?
     WHERE topology_id = ? AND status = 'active'
       AND id IN (
         SELECT entity_id FROM entity_retire_counter
         WHERE topology_id = ? AND source_id = ?
           AND miss_count >= ?
       )`,
    )
    .run(syncNow, topologyId, topologyId, sourceId, RETIRE_THRESHOLD_SYNCS)
  return result.changes
}

// ---------------------------------------------------------------------------
// Public API - the link entities a bake names merged links by (read-only registry access)
// ---------------------------------------------------------------------------

/**
 * The registry's link entities by the two ends they join: each end's port entity, or its node
 * entity where the end names no port, the two joined by `|` in order (the key a link is
 * registered by). Where two entities hold one pair of ends, the oldest. Alias-resolved, so a
 * merged entity reads as its survivor. A bake names each merged link by this
 * (`elementEntities`); nothing is looked up again afterwards.
 */
export function readLinkEntities(topologyId: string, db: Database): Record<string, string> {
  const rows = db
    .query<{ value: string; entity_id: string }, [string]>(
      `SELECT entity_identity_key.value AS value, entity_identity_key.entity_id AS entity_id
         FROM entity_identity_key
         JOIN entity_registry r ON r.id = entity_identity_key.entity_id
        WHERE entity_identity_key.topology_id = ? AND entity_identity_key.kind = 'link'
          AND entity_identity_key.key = 'endpoints' AND ${LIVE_KEY}
        ORDER BY r.first_seen_at DESC, r.id DESC`,
    )
    .all(topologyId)
  const out: Record<string, string> = {}
  // oldest last, so it is the one kept
  for (const row of rows) out[row.value] = resolveAlias(asEntityId(row.entity_id), db)
  return out
}
