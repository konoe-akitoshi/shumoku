// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only
// For commercial licensing, contact: contact@shumoku.dev

import type { DrawingLayer, inputModel as input, NetworkModel } from '@shumoku/core'
import type {
  Identity,
  LinkObservation as PluginLinkObservation,
  NodeObservation as PluginNodeObservation,
  PortObservation as PluginPortObservation,
  SubgraphObservation as PluginSubgraphObservation,
  NodeExclusion,
  Provenance,
  ScopeFilter,
} from '@shumoku/plugin-sdk'

// ============================================
// Entity Identity Branding
// ============================================

/**
 * Stable entity id minted by the server-side entity registry (ULID).
 * Branded so element-id strings can't silently flow into entity-keyed
 * storage. Construct only at trust boundaries via `asEntityId`.
 *
 * Trust boundaries:
 *   - Mint: `generateUlid()` in entity-registry.ts
 *   - DB read: row-cast helper in services/topology.ts
 *   - HTTP param: route boundary with DB-lookup validation
 *   - Tests: fixture literals
 */
export type EntityId = string & { readonly __entityId: unique symbol }

/**
 * Trust-boundary cast — DB reads, registry mint, wire-format parse.
 * Use ONLY at: mint, DB row reads, HTTP param boundaries, and tests.
 * If you find yourself casting mid-logic, fix the signature above you instead.
 */
export function asEntityId(id: string): EntityId {
  return id as EntityId
}

// ============================================
// Discovery Policy & Attachments
// ============================================

/**
 * How a node / subgraph / topology participates in discovery.
 *
 * Mode determines scheduler behaviour, drift / freshness semantics,
 * and alert suppression downstream. Display behaviour is *separate* —
 * a `disabled` node still renders if any authored / observed data
 * exists for it; hiding from the diagram is a future `display` axis.
 *
 *   - `auto`     — scheduled discovery target; freshness and drift
 *                  are tracked, alerts may fire on stale / failure.
 *   - `observe`  — discover, but do NOT auto-adopt observation values.
 *                  Discoveries surface as drift candidates that the
 *                  operator reconciles.
 *   - `disabled` — unmanaged / excluded. No probing, no freshness
 *                  ageing, no drift noise, no stale alerts. Use for
 *                  vendor-managed gear, decommissioned hardware, lab
 *                  segments you want quiet. If you want the node to
 *                  keep displaying with curated values, curate it — the
 *                  project overlay's overrides carry through the resolver
 *                  regardless of discovery mode.
 *
 * History: an earlier revision had a fourth mode `manual-only` meaning
 * "the operator's content is authoritative". That collapses onto
 * `disabled` once you realise the project overlay (the first contribution
 * in the merge's ordering) is independent of discovery mode — the resolver
 * always folds it in. Keeping `manual-only` around invited an impossible state.
 */
export type DiscoveryMode = 'auto' | 'observe' | 'disabled'

/**
 * A unit of authored intent attached to a node — or to a subgraph / the
 * topology default, where `access` and `policy` are inherited by
 * descendants (`topology → subgraph (nearest ancestor wins) → node`).
 * Resolve the effective access/policy at a node via
 * `computeEffectivePolicy()` rather than walking the chain ad-hoc.
 *
 * Attribute overrides (name / model / vendor) are deliberately NOT
 * attachments: they are the authored node's own `label` / `spec`, which
 * the resolver already prefers over observed values. The UI presents
 * them as a "Facts" card over those native fields.
 */
export type Attachment = AccessAttachment | PolicyAttachment | MetricsBindingAttachment

/**
 * Provenance stamped by `resolve()` onto every attachment in the resolved
 * graph: which source contributed it. The project's own (intrinsic)
 * contribution carries `source: 'intrinsic'`; an observed attachment carries
 * the observing source's id. The discovery UI reads this to render
 * observed-derived rows read-only (no ✕) and intrinsic rows editable — the
 * fix for "✕ doesn't remove an observed access". Optional: freshly-saved
 * attachments omit it, and resolve fills it in.
 */
export interface AttachmentMeta {
  provenance?: Provenance
}

/**
 * How to read a device: a protocol plus its connection params. Only
 * `snmp` is wired today; the other protocols reserve the shape so the
 * "+ Add" menu and the read layer can grow without a type overhaul. A
 * node/subgraph/topology may carry several (e.g. SNMP + SSH later).
 */
export type AccessAttachment = (
  | { kind: 'access'; protocol: 'snmp'; community?: string; version?: '2c' | '3' }
  | { kind: 'access'; protocol: 'ssh'; username?: string; port?: number }
  | { kind: 'access'; protocol: 'netconf' | 'http' }
) &
  AttachmentMeta

/** Discovery scheduling for a node / subgraph / topology default. */
export interface PolicyAttachment extends AttachmentMeta {
  kind: 'policy'
  mode?: DiscoveryMode
  /**
   * Expected freshness budget in milliseconds. A node is fresh when
   * `lastObservedAt + intervalMs ≥ now`. Only meaningful for `auto` /
   * `observe` modes — ignored for `disabled`.
   */
  intervalMs?: number
}

/**
 * Binds an element to the metrics provider that supplies its live values
 * (axis 2 — the "mapping", modeled as a dependency-resolution field on the
 * resolved element rather than a side store). Folded by `resolve()` exactly
 * like access/policy, so it inherits identity-keyed re-sync follow,
 * priority-merge, suppression, and provenance for free.
 *
 * Lives on a `Node` (node binding → host) or a `NodePort` (link binding →
 * interface). The match key is IDENTITY, never a name string: `hostId` /
 * `interfaceIdentity` are the durable keys; `hostName` / `interfaceName` are
 * human labels and migration fallbacks only, so a provider-side rename
 * re-resolves instead of breaking.
 *
 * Today bindings are authored/human contributions. A future
 * binding-discovery capability could let a metrics source emit them as
 * observations, at which point auto-map becomes mostly observed — the model
 * already accommodates that additively.
 *
 * See `apps/server/docs/design/topology-composition-store.md § 1`.
 */
export interface MetricsBindingAttachment extends AttachmentMeta {
  kind: 'metrics-binding'
  /** Which metrics data source supplies values for this element. */
  sourceId: string
  /** Node binding: host id within that source (durable match key). */
  hostId?: string
  /** Node binding: host display name (label / migration fallback only). */
  hostName?: string
  /** Link binding (on NodePort): source-side interface identity (match key). */
  interfaceIdentity?: Identity
  /** Link binding: interface display name (label / migration fallback only). */
  interfaceName?: string
  /** Link bandwidth override in bits per second. */
  bandwidth?: number
}

/**
 * Stable merge / suppression key for an attachment. `access` is keyed per
 * protocol (SNMP and SSH are distinct slots); `metrics-binding` is keyed per
 * metrics source (two metrics sources can each bind one element — but ONE
 * binding per (source, element) is the invariant; extend with a role segment
 * if per-metric-role binding is ever needed, don't overload the slot); every
 * other kind keys by its `kind`. The resolver merges attachments by this key
 * (the first contribution in the ordering wins per key) and the human suppresses by it
 * (`suppressedAttachments`). One definition so merge and suppression never
 * disagree on what "the same attachment slot" means.
 */
export function attachmentKey(a: Attachment): string {
  if (a.kind === 'access') return `access:${a.protocol}`
  if (a.kind === 'metrics-binding') return `metrics-binding:${a.sourceId}`
  return a.kind
}

// ============================================
// Server Observation Layer & SourceNetwork
// ============================================

/** Server port observation record (adds authored attachments, suppressions, and entityId). */
export interface PortObservation extends PluginPortObservation {
  /**
   * Access / policy / metrics-binding attachments on this port. Link metric
   * bindings (`kind: 'metrics-binding'`) live here, keyed by port name, so
   * the resolver folds them across re-scans like node attachments. See
   * `Attachment` and `attachmentKey`.
   */
  attachments?: Attachment[]
  /**
   * Attachment keys (see `attachmentKey`) the human explicitly removed — the
   * port-level counterpart to `NodeObservation.suppressedAttachments`. Survives
   * re-scan so a re-supplied binding won't resurrect a deleted one.
   */
  suppressedAttachments?: string[]
  /**
   * Stable entity id from the server-side entity registry; absent for
   * graphs not resolved through it.
   */
  entityId?: EntityId
}

/** Server node observation record (adds authored attachments, suppressions, and entityId). */
export interface NodeObservation extends PluginNodeObservation {
  /**
   * Authored overlay for this node: access (how to read it) and policy
   * (discovery scheduling) attachments. Access/policy merge with the
   * parent subgraph and topology default via `computeEffectivePolicy()`.
   * Set on the **resolved** / **authored** node so overrides survive
   * re-scans. Attribute overrides (name/model/vendor) are NOT here — they
   * are this node's own `label` / `spec`.
   */
  attachments?: Attachment[]
  /**
   * Attachment keys (see `attachmentKey`) the human has explicitly removed —
   * the negative counterpart to `attachments`. A node is one thing every
   * source contributes to; the human (first in the ordering) can add / override a
   * value (`attachments`) AND remove one a source supplied (here). There are
   * no observed/authored layers — this is just the human asserting "no
   * attachment of this key". `resolve()` drops any merged attachment whose
   * key is listed, so a deleted access stays gone across re-scans (the
   * assertion persists) until Reset removes the whole human contribution.
   * Meaningful on the human contribution; the resolver passes it through onto
   * the resolved node so the UI can round-trip it.
   */
  suppressedAttachments?: string[]
  /**
   * Stable entity id from the server-side entity registry; absent for
   * graphs not resolved through it.
   */
  entityId?: EntityId
}

/** Server link observation record (adds entityId). */
export interface LinkObservation extends PluginLinkObservation {
  /**
   * Stable entity id from the server-side entity registry; absent for
   * graphs not resolved through it.
   */
  entityId?: EntityId
}

/** Server subgraph observation record (adds inherited attachments). */
export interface SubgraphObservation extends PluginSubgraphObservation {
  /**
   * Access / policy attachments inherited by every descendant node
   * (unless that node attaches its own). For nested subgraphs the
   * nearest ancestor wins per field. Compute the effective value with
   * `computeEffectivePolicy()` — don't walk the chain by hand.
   */
  attachments?: Attachment[]
}

/** Ports are keyed by the port name a link end writes, such as `ge-0/0/1`. */
type ByPort<T> = Readonly<Record<string, T>>

/** Full Server observation layer (provenance, identities, attachments, exclusions, entityIds). */
export interface ObservationLayer {
  readonly nodes?: Readonly<
    Record<
      input.NodeId,
      NodeObservation & {
        readonly ports?: ByPort<PortObservation>
        /** Fields a source keeps as it found them, such as its own host id. */
        readonly metadata?: Readonly<Record<string, unknown>>
      }
    >
  >
  readonly links?: Readonly<
    Record<
      input.LinkId,
      LinkObservation & {
        /** Fields a source keeps as it found them, such as how it found the link. */
        readonly metadata?: Readonly<Record<string, unknown>>
      }
    >
  >
  readonly groups?: Readonly<Record<input.GroupId, SubgraphObservation>>
  /** Defaults every node inherits through its groups. */
  readonly attachments?: readonly Attachment[]
  readonly exclusions?: readonly NodeExclusion[]
}

/** Server contribution: configuration + full Server observation layer + drawing layer. */
export interface SourceNetwork {
  readonly network: input.Network
  readonly observation?: ObservationLayer
  /** How the contributor would have its nodes drawn, such as the icons it knows. */
  readonly drawing?: DrawingLayer
}

/** Server model paired with its full observation record. */
export interface ObservedModel {
  readonly model: NetworkModel
  readonly observation?: ObservationLayer
}

/** Tuning knobs for `resolveNetwork()`. All optional. */
export interface ResolveOptions {
  /**
   * Number of consecutive failed scans before a source's missing
   * observations count as retractions. Default `3`.
   */
  retractAfterMissedScans?: number
  /**
   * Observations older than this (ms) are ignored for conflict
   * detection. They still show in inspector history. Default 30 days.
   */
  staleThresholdMs?: number
  /**
   * Topology-level scope predicate. When it carries any `include`/`exclude`
   * criterion, resolve drops every node cluster that doesn't satisfy it
   * (operator-curated intrinsic nodes are always kept). Absent / empty → no
   * topology-level scoping. Orthogonal to, and applied after, region scope.
   */
  scope?: ScopeFilter
  /**
   * Registry entity ids for the project's own nodes and ports, as a snapshot's `entities`. The
   * project is registered like any source; with its entities the merge names every cluster's
   * entity, the project's included, and nobody has to look a node up again afterwards.
   */
  projectEntities?: { nodes: Record<string, string>; ports: Record<string, string> }
}
