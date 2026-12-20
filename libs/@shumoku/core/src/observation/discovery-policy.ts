// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only
// For commercial licensing, contact: contact@shumoku.dev

/**
 * Discovery-policy resolution: computes the *effective* policy at a
 * given node by merging the inheritance chain
 *
 *     runtime default → topology default → subgraph (nearest ancestor)
 *       → node override
 *
 * Nearest ancestor wins for nested subgraphs. Per-field merge — a
 * subgraph that only overrides `intervalMs` still inherits `mode`
 * from the topology default.
 *
 * Why a centralised helper:
 *   - The same logic runs server-side (scheduler, resolver, API
 *     responses) and client-side (badges, "Why this state?" modal).
 *     Drifting two implementations apart is a known source of bugs.
 *   - Codex's review explicitly called out
 *     "effective policy はフロントで都度推測せず、API が返す". This
 *     module is the single source of truth; the API just stringifies
 *     its output.
 */

import type { ObservationLayer } from '../models/network-model.js'
import type { Attachment, DiscoveryMode, NetworkGraph } from '../models/types.js'

/**
 * The fully-resolved policy actually applied at a node — every field
 * is concrete. The contributing `policy` / `access` attachments have
 * optional fields to support the merge chain; this is the merged result.
 */
export interface EffectiveDiscoveryPolicy {
  mode: DiscoveryMode
  intervalMs: number
  /**
   * Resolved SNMP community string. `undefined` means "use the
   * plugin's config-wide community"; consumers should not invent a
   * fallback when this is missing.
   */
  community?: string
  /**
   * Where each field came from in the inheritance chain. Useful for
   * the "Inherits from: Subgraph X" hint in the node detail modal.
   */
  source: {
    mode: 'node' | 'subgraph' | 'topology' | 'default'
    intervalMs: 'node' | 'subgraph' | 'topology' | 'default'
    community: 'node' | 'subgraph' | 'topology' | 'default'
  }
}

/**
 * Runtime fallbacks used when no layer of the chain supplies a value.
 *
 *   - `auto`: discovery is on by default — the system has to opt out
 *     intentionally, not in.
 *   - 30 minutes: matches what we 'd have used as the SNMP-source
 *     freshness budget before consolidation. Loose enough that a
 *     scheduled SNMP scan can comfortably catch up, tight enough that
 *     a missed re-poll surfaces inside an hour.
 */
export const RUNTIME_DEFAULT: { mode: DiscoveryMode; intervalMs: number } = {
  mode: 'auto',
  intervalMs: 30 * 60 * 1000,
}

/** A node or a group as the policy chain sees it: its parent group and its attachments. */
export interface PolicyLayer {
  parent?: string
  attachments?: readonly Attachment[]
}

/** Input to `computeEffectivePolicy` — kept as a record so callers
 *  don 't have to construct a full `NetworkGraph` for unit tests. */
export interface PolicyContext {
  /** The node whose effective policy we want: its parent group and its own attachments. */
  node: PolicyLayer
  /** Group lookup, keyed by group id. Used to walk ancestors. */
  subgraphs?: ReadonlyMap<string, PolicyLayer>
  /** Topology-wide default attachments. */
  topologyDefault?: readonly Attachment[]
}

/** Effective fields a single attachment layer contributes: `mode` /
 *  `intervalMs` from a `policy` attachment, `community` from an
 *  `access:snmp` attachment. First of each kind wins within a layer. */
function readLayer(attachments: readonly Attachment[] | undefined): {
  mode?: DiscoveryMode
  intervalMs?: number
  community?: string
} {
  let mode: DiscoveryMode | undefined
  let intervalMs: number | undefined
  let community: string | undefined
  for (const a of attachments ?? []) {
    if (a.kind === 'policy') {
      if (mode === undefined && a.mode !== undefined) mode = a.mode
      if (intervalMs === undefined && a.intervalMs !== undefined) intervalMs = a.intervalMs
    } else if (a.kind === 'access' && a.protocol === 'snmp') {
      if (community === undefined && a.community !== undefined) community = a.community
    }
  }
  return {
    ...(mode !== undefined && { mode }),
    ...(intervalMs !== undefined && { intervalMs }),
    ...(community !== undefined && { community }),
  }
}

export function computeEffectivePolicy(ctx: PolicyContext): EffectiveDiscoveryPolicy {
  // Walk node → ancestor subgraphs → topology default → runtime fallback.
  // The first layer to supply each field wins.
  const layers: Array<{
    origin: EffectiveDiscoveryPolicy['source']['mode']
    attachments: readonly Attachment[] | undefined
  }> = [{ origin: 'node', attachments: ctx.node.attachments }]

  let currentParent: string | undefined = ctx.node.parent
  const seen = new Set<string>()
  while (currentParent && ctx.subgraphs?.has(currentParent) && !seen.has(currentParent)) {
    seen.add(currentParent)
    const sg = ctx.subgraphs.get(currentParent)
    layers.push({ origin: 'subgraph', attachments: sg?.attachments })
    currentParent = sg?.parent
  }
  layers.push({ origin: 'topology', attachments: ctx.topologyDefault })

  let mode: DiscoveryMode | undefined
  let modeOrigin: EffectiveDiscoveryPolicy['source']['mode'] | undefined
  let intervalMs: number | undefined
  let intervalOrigin: EffectiveDiscoveryPolicy['source']['intervalMs'] | undefined
  let community: string | undefined
  let communityOrigin: EffectiveDiscoveryPolicy['source']['community'] | undefined

  for (const layer of layers) {
    const v = readLayer(layer.attachments)
    if (mode === undefined && v.mode !== undefined) {
      mode = v.mode
      modeOrigin = layer.origin
    }
    if (intervalMs === undefined && v.intervalMs !== undefined) {
      intervalMs = v.intervalMs
      intervalOrigin = layer.origin
    }
    if (community === undefined && v.community !== undefined) {
      community = v.community
      communityOrigin = layer.origin
    }
    if (mode !== undefined && intervalMs !== undefined && community !== undefined) break
  }

  return {
    mode: mode ?? RUNTIME_DEFAULT.mode,
    intervalMs: intervalMs ?? RUNTIME_DEFAULT.intervalMs,
    ...(community !== undefined && { community }),
    source: {
      mode: modeOrigin ?? 'default',
      intervalMs: intervalOrigin ?? 'default',
      community: communityOrigin ?? 'default',
    },
  }
}

/**
 * True when the node should NOT be auto-touched by the scheduler or
 * by any source's discovery pass — convenience predicate that hides
 * the mode comparison from callers that just need a yes/no answer.
 */
export function isExcluded(policy: EffectiveDiscoveryPolicy): boolean {
  return policy.mode === 'disabled'
}

/**
 * True when absence in a snapshot should be treated as evidence
 * (retract / mark stale). False when the snapshot 's absence is
 * meaningless because the node was deliberately not asked.
 *
 * This is the *critical* anti-footgun call codex flagged: if we
 * post-filter excluded nodes out of a NetBox snapshot whose status
 * is `ok` (= absence trusted), the resolver would happily interpret
 * the missing entry as "NetBox says it 's gone". We never want that.
 */
export function absenceImpliesRetraction(policy: EffectiveDiscoveryPolicy): boolean {
  return policy.mode === 'auto' || policy.mode === 'observe'
}

/**
 * Convenience: compute the effective discovery policy for a node of a drawn graph, whose
 * attachments are in the observation record beside it. Walks the graph's subgraphs once into a
 * lookup map, joining each with its record, then delegates to `computeEffectivePolicy`.
 *
 * The resolver, the scheduler, and the API "GET effective policy for
 * this node" surface all need the same answer; they call this helper.
 */
export function effectivePolicyForNode(
  graph: Pick<NetworkGraph, 'subgraphs'>,
  observation: Pick<ObservationLayer, 'groups' | 'attachments'> | undefined,
  node: PolicyLayer,
): EffectiveDiscoveryPolicy {
  const subgraphs = new Map<string, PolicyLayer>()
  for (const sg of graph.subgraphs ?? []) {
    const attachments = observation?.groups?.[sg.id]?.attachments
    subgraphs.set(sg.id, {
      ...(sg.parent !== undefined && { parent: sg.parent }),
      ...(attachments !== undefined && { attachments }),
    })
  }
  return computeEffectivePolicy({
    node,
    subgraphs,
    ...(observation?.attachments !== undefined && { topologyDefault: observation.attachments }),
  })
}
