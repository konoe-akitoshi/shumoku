// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only
// For commercial licensing, contact: contact@shumoku.dev

/**
 * Shared observation, identity, scope, and exclusion types for plugins, Server API, and Server Web.
 *
 * `@shumoku/core` holds only the pure network configuration and drawing model (`NetworkModel`,
 * `DrawingLayer`, `NetworkGraph`). Everything about what external sources observed beside the
 * configuration (`Provenance`, `Identity`, `ObservationLayer`, `SourceNetwork`, `sourceToGraph`,
 * `RegionIdentity`, `ScopeFilter`, `MembershipCriterion`, `NodeExclusion`) lives here.
 */

import {
  type DrawingLayer,
  type inputModel as input,
  type NetworkGraph,
  toNetworkGraph,
} from '@shumoku/core'

// ============================================
// Provenance & Identity
// ============================================

/**
 * Where a node / link / port / group value came from, in the observation record kept beside a
 * model (`ObservationLayer`). A source's contribution may stamp its `<sourceId>` here; the merge
 * (`resolveNetwork`) fills `state` when folding contributions. It is never part of a drawn
 * graph. See `apps/server/docs/design/topology-foundation*.md` for the full design.
 *
 * `source` is an open string (not a union) so external plugins can
 * supply their own identifier without SDK edits — same regime as
 * `Alert.source`.
 */
export interface Provenance {
  /**
   * Source identifier. `'intrinsic'` is the reserved value for the project's own
   * contribution (the topology's intrinsic, project-owned assertions — what the
   * editor writes). It is NOT a "human" layer: it's the ownership/lifecycle
   * distinction (intrinsic vs external feed), the only one the model keeps. Any
   * other value is an external source id (open string, like `Alert.source`).
   */
  source: string
  /**
   * Set by the resolver. Snapshots leave this undefined.
   * - `intrinsic-only`: only the project's own contribution asserts it
   * - `discovered-only`: only external feed(s) assert it
   * - `confirmed`: both
   * - `conflicting`: external feeds disagree (no intrinsic value to settle it), or, on a link,
   *   the record and an observation put the same cable on different ports: it is drawn as
   *   observed, and the record's ports are kept in its observation (`metadata.recordedPorts`,
   *   end for end with the link's endpoints)
   */
  state?: 'confirmed' | 'intrinsic-only' | 'discovered-only' | 'conflicting'
  /** Unix ms — when the source observed this value. */
  observedAt?: number
}

/**
 * The keys a hosts or metrics source reports for a host or one of its interfaces, so a node or a
 * port of the configuration can be matched to it: a host's `mgmtIp` is matched against a node's
 * `address`, `chassisId` / `sysName` / `mac` against the node's own; an interface's `ifName`
 * against a port's name, `mac` against its `mac`. Not part of a network: what identifies a
 * device in the network is written on the node itself (`inputModel.Node`), and a source's own
 * identifiers ride in its observation (`NodeObservation.vendorIds`, `PortObservation.ifIndex`).
 */
export interface Identity {
  /** Management IP (v4 or v6 as a string). */
  mgmtIp?: string
  /** LLDP chassisId (MAC or vendor string). */
  chassisId?: string
  /** SNMP sysName. */
  sysName?: string
  /** ifIndex, the SNMP agent's numbering of the interface. */
  ifIndex?: number
  /** ifName ("GigabitEthernet1/0/1"). */
  ifName?: string
  /** Interface MAC, or the device's own. */
  mac?: string
  /** Source-specific identifiers, e.g. `{ 'netbox-device-id': '42' }`. */
  vendorIds?: Record<string, string>
}

// ============================================
// Region Identity, Scope & Exclusions
// ============================================

/**
 * Region identity for cross-source subgraph merge. A subgraph that carries an
 * identity is treated as a REGION: subgraphs from different sources whose
 * identities share ANY key are merged into one region by resolve() — the same
 * any-key clustering nodes use. Without identity a subgraph stays source-local
 * (each source keeps its own group).
 */
export interface RegionIdentity {
  /** Human-facing region name; also a match key (`name=<value>`). */
  name?: string
  /** Namespaced keys, e.g. `{ 'zabbix-hostgroup': '98', 'netbox-site': 'backbone' }`. */
  keys?: Record<string, string>
}

/**
 * One rule of a topology's {@link ScopeFilter}, matched against a node whichever source placed it.
 *
 * - `name`     — `value` (a regex) matches the node's label or its `sysName`.
 * - `subnet`   — the node's `address` falls inside the IPv4 CIDR `value`.
 * - `metadata` — the node's observation `metadata[key]` equals `value` (string compare).
 */
export interface MembershipCriterion {
  attr: 'name' | 'subnet' | 'metadata'
  value: string
  /** Metadata key to read when `attr === 'metadata'`. */
  key?: string
}

/**
 * A topology-level scope: the SINGLE, plugin-independent definition of which
 * nodes the topology covers, as a list of {@link MembershipCriterion} rules. A node is in scope when it matches an
 * `include` criterion (or `include` is empty) AND no `exclude` criterion.
 * Both empty → no scoping (open-world union).
 *
 * This is the common shape every topology source's "what to pull" filter folds
 * into (Zabbix host groups, NetBox sites/tags/roles, subnets → criteria).
 * Plugins MAY push it down to their upstream query for efficiency, but resolve()
 * enforces it post-merge regardless, so coverage never depends on push-down.
 */
export interface ScopeFilter {
  include?: MembershipCriterion[]
  exclude?: MembershipCriterion[]
}

/**
 * One hidden-node rule, kept in the project's observation record (`ObservationLayer.exclusions`).
 * Matches a merged node when ANY present key equals the node's attribute in the configuration:
 * `mgmtIp` its `address`, `chassisId` its `chassisId`, `sysName` its `sysName`. Keyed by those
 * rather than by node id so a hide survives a re-scan that re-numbers ephemeral ids. At least one
 * key should be set; an all-empty entry matches nothing (ignored).
 */
export interface NodeExclusion {
  mgmtIp?: string
  chassisId?: string
  sysName?: string
}

// ============================================
// Element Observations & SourceNetwork
// ============================================

/**
 * The observation record of a port: what a source said of it beyond the configuration.
 * A port is recognized across sources by its name (the interface name) and its `mac`,
 * both written in the configuration; this record holds the rest.
 */
export interface PortObservation {
  /** Observation provenance (which source last asserted this port). */
  provenance?: Provenance
  /**
   * The SNMP agent's number for the interface, as the source read it. An agent may renumber
   * across reboots, so it is the source's own identifier, not a fact of the configuration.
   */
  ifIndex?: number
}

/** The observation record of a node: what a source said of it beyond the configuration. */
export interface NodeObservation {
  /**
   * Presence claim this contribution makes about the node (resolve input only):
   * - `'scoop'` (default, also when omitted) — positive: "this node exists".
   * - `'anchor'` — NO presence claim: the node carries identity / attachments
   *   only, to ride onto a node some OTHER contribution scoops.
   */
  presence?: 'scoop' | 'anchor'
  /** Observation provenance (which source last asserted this node). */
  provenance?: Provenance
  /**
   * The source's own identifiers for the node, by namespace, e.g. `{ 'netbox-device-id': '42' }`.
   * A key the source alone understands: the merge matches on it as on the configuration's
   * attributes (address, chassisId, sysName, mac), and it never reaches the drawing.
   */
  vendorIds?: Record<string, string>
  /**
   * The address the device answered on when this source read it from the device itself (over
   * SNMP, say): not an address it reported, but the one it was reached at.
   */
  answeredAt?: string
}

/** Observation layer of a link: what a source said of it beyond the configuration. */
export interface LinkObservation {
  /** Presence claim (resolve input only), mirroring `NodeObservation.presence`. */
  presence?: 'scoop' | 'anchor'
  /** Observation provenance (which source last asserted this link). */
  provenance?: Provenance
}

/** Observation layer of a subgraph: what a source said of it beyond the configuration. */
export interface SubgraphObservation {
  /**
   * Region identity — when set, resolve() merges this subgraph with same-region
   * subgraphs from other sources (any-key match). See {@link RegionIdentity}.
   */
  identity?: RegionIdentity
  /**
   * Scope marker (resolve input only). `'closed'` makes this region a closed
   * world: resolve() drops any node cluster that is not a member of some closed
   * region. Default (undefined) = open.
   */
  scope?: 'closed'
  /** Observation provenance (which source last asserted this subgraph). */
  provenance?: Provenance
}

/** Ports are keyed by the port name a link end writes, such as `ge-0/0/1`. */
type ByPort<T> = Readonly<Record<string, T>>

/** Observation layer emitted by a topology plugin. */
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
}

/**
 * One contribution to a network, in the configuration's shape: what one source found,
 * with what the source says of it beyond the configuration (its own identifiers, provenance)
 * and how it would have the network drawn. Keyed by the contributor's own ids.
 */
export interface SourceNetwork {
  readonly network: input.Network
  readonly observation?: ObservationLayer
  /** How the contributor would have its nodes drawn, such as the icons it knows. */
  readonly drawing?: DrawingLayer
}

/** Draws one contribution on its own: its network and how it would have it drawn. */
export function sourceToGraph(source: Pick<SourceNetwork, 'network' | 'drawing'>): NetworkGraph {
  const { network, drawing } = source
  return toNetworkGraph({ config: network, ...(drawing && { drawing }) })
}
