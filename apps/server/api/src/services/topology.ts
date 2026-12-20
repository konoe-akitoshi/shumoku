/**
 * Topology Service
 * Manages network topologies with database persistence.
 *
 * Storage model: the `topologies` table holds only the topology shell
 * (name, share_token, composition_revision). Sources live in
 * `topology_data_sources` (m2m). Every contribution is stored DB-native in the
 * `contribution_*` store (decomposed into queryable element/link/attachment rows;
 * see db-native-persistence.md). `topology_observations` is now just the
 * append-only audit/history log. The metrics mapping is not in the resolved
 * graph: `buildMappingsBySource` reads a source's `metrics-binding` attachments
 * as defaults and the entity-keyed `metrics_mapping` rows over them; a bake's merged model,
 * its record and its scene are materialized in `topology_resolved_graph`, and
 * the graph is drawn from the model when read.
 *
 * Two kinds of contribution, distinguished by `attachment_id`:
 *   - **source contributions** (`attachment_id` set) — every attached source's
 *     latest graph, INCLUDING an explicitly-added hand-drawn Manual source. ALL of
 *     them are written the SAME way: `ObservationsService.record()` →
 *     `materializeContribution`. A Manual source's editor save is just an
 *     observation with the human as the "scanner" — no manual-specific path.
 *     Folded by priority.
 *   - **the project overlay** (`attachment_id` NULL, {@link PROJECT_SOURCE}) — the
 *     operator's curation: exclusions, overrides, metrics bindings, display
 *     settings. Written by `writeProjectOverlay` (never spawns a data source).
 *     Fed to `resolve()` as the project's own `authored` input.
 */

import crypto from 'node:crypto'
import type {
  Attachment,
  DrawingScene,
  EntityId,
  Link,
  MembershipCriterion,
  NetworkGraph,
  NetworkModel,
  Node,
  ObservationLayer,
  ScopeFilter,
  SourceNetwork,
  SourceSnapshot,
} from '@shumoku/core'
import {
  asEntityId,
  deriveMapping,
  mapWithConcurrency,
  sampleNetworkModel,
  toNetworkGraph,
} from '@shumoku/core'
import { generateId, getDatabase, timestamp } from '../db/index.js'
import type { Database } from '../db/sqlite.js'
import { pluginRegistry } from '../plugins/registry.js'
import type {
  LinkContribution,
  LinkMetricsMapping,
  MetricsData,
  MetricsMapping,
  NodeContribution,
  NodeMetricsMapping,
  ScopeMode,
  Topology,
  TopologyInput,
} from '../types.js'
import { buildNetwork, ingestNetwork } from './contribution-store.js'
import type { DataSourceService } from './datasource.js'
import { isDeriving, kickDerivation } from './derivation.js'
import { shownModel } from './display-filter.js'
import { adoptOrMintForGraph, readLinkEntities, resolveEntityAlias } from './entity-registry.js'
import { planLinkAutoMap, unionInterfacesAcrossSources } from './link-automap.js'
import type { ResolvedEntities, ResolvedRecord } from './resolved-record.js'
import { computeScopeSources } from './scope-sources.js'
import { TopologySourcesService } from './topology-sources.js'

/**
 * How long `getParsed` waits for an in-flight bake before falling back to
 * stale-serving. Small topologies finish inside this window, so the common
 * case still returns fresh data in one request.
 */
const DERIVE_WAIT_MS = 3_000

/**
 * Sentinel `source_id` of the **project overlay** — the project's own
 * own contribution, first in the order (`attachment_id` NULL, one per topology, enforced by
 * `idx_contrib_one_intrinsic`). It is NOT a data source: it holds the operator's
 * curation over the composed result — exclusions (`presence='hide'`), field
 * overrides, metrics bindings, and graph-level display settings (edge style).
 * `resolve()` folds it as the project's own `authored` input. The value is kept as
 * `'intrinsic'` so the existing partial unique index applies with no migration.
 *
 * This is the contrast to a Manual *data source* (`attachment_id` set): Manual is
 * now ONLY for explicitly-added hand-drawn graphs and is folded like any other
 * source. Curation never spawns a Manual source — it writes the project overlay.
 */
const PROJECT_SOURCE = 'intrinsic'

/** Bare topology row — no content_json column post-migration-010. */
interface TopologyRow {
  id: string
  name: string
  share_token: string | null
  scope_mode: string | null
  scope_source_id: string | null
  composition_mode: string | null
  created_at: number
  updated_at: number
}

function rowToTopology(row: TopologyRow): Topology {
  return {
    id: row.id,
    name: row.name,
    // Topology is just the shell. No content, no source pointers — sources live
    // in the m2m topology_data_sources table; mappingJson is derived from bindings.
    ...(row.share_token !== null ? { shareToken: row.share_token } : {}),
    scopeMode: (row.scope_mode as Topology['scopeMode']) ?? 'auto',
    ...(row.scope_source_id !== null ? { scopeSourceId: row.scope_source_id } : {}),
    compositionMode: (row.composition_mode as Topology['compositionMode']) ?? 'additive',
    // Filled by the service from topology_scope_criteria (rowToTopology has no db).
    scope: { include: [], exclude: [] },
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

interface ScopeCriterionRow {
  kind: string
  attr: string
  key: string | null
  value: string
}

/**
 * A `metrics_mapping` row (Phase 2): the mapping keyed by stable entity id.
 * `entity_id` is cast at the DB-read boundary via `castMappingRow`.
 */
interface MetricsMappingRow {
  entity_id: EntityId
  kind: string
  source_id: string
  payload_json: string
}

/**
 * Cast a raw DB row to MetricsMappingRow, branding entity_id at the DB boundary.
 * Trust boundary: metrics_mapping.entity_id values are ULIDs stored by writeMappingRows.
 */
function castMappingRow(raw: {
  entity_id: string
  kind: string
  source_id: string
  payload_json: string
}): MetricsMappingRow {
  return { ...raw, entity_id: asEntityId(raw.entity_id) }
}

/**
 * Persisted payload of a `link` metrics_mapping row. The monitored node is
 * referenced by its stable entity id (`monitoredNodeEntityId`) so it survives the
 * Phase 3 element-id flip. `monitoredNodeId` only appears in legacy rows written
 * before the flip and is treated as a stale element id on read.
 */
interface StoredLinkMapping {
  monitoredNodeEntityId?: EntityId
  /** Legacy (pre-Phase-3) rows only: a now-stale resolved element id. */
  monitoredNodeId?: string
  interface?: string
  bandwidth?: number
}

/**
 * Bump when the resolve/layout algorithms change shape, so persisted
 * `topology_resolved_graph` artifacts built by an older version are treated as
 * stale and recomputed without a manual purge.
 */
// v8: container-overlap is a BLOCKING constraint — post-search feasibility
// rounds widen gaps until all container boxes are disjoint.
// v9: composite layout for typed/role-driven graphs — eccentricity apex,
// tidy-tree centering, horizontal tier spread, depth-based zone banding (#526).
// v10: LayoutProblem-based compound semantic layout replaces the legacy
// zone/row/band composite placement; existing artifacts must rebake.
// v11: LayoutProblem projection layout changes node/group coordinates;
// invalidate v10 artifacts produced during the transition.
// v12: router gutter bypass no longer treats node boxes as gutter obstacles;
// invalidate artifacts with over-detoured local wires.
// v13: comb bus routing no longer applies to singleton child rows and no
// longer emits y-backtracking bends.
// v14: role-driven ranks use directed topology dependencies first; soft
// device tiers no longer place firewalls above upstream routers.
// v18: entity registry Phase 1 — entityId field added to nodes/ports/links
// v19: composite edges return to log display widths; vertical risers separate by ink width
// v20: entity registry Phase 3 — node.id/link.id ON the resolved graph (+ layout
// + resolved artifact) are flipped to their stable entity ids; old-id artifacts
// must rebake so persisted references (metrics mapping, weathermap) key on ULIDs.
// v22: port-attachment — routed polylines terminate ON their ports (corridor
// shifts no longer displace terminals) and run in from→to order; old artifacts
// carry detached endpoints.
// v24: nodes, segments and links carry annotations from the configuration (addresses, AS,
// description, hosts) that size nodes and place link text, and a VM is laid out beside its host;
// old artifacts lack them.
// v25: the drawing engine replaces the tiered layout: the baked artifact is a `scene` (cards,
// groups, wires, ports) instead of a layout + resolved layout; old artifacts cannot be read.
// v26: one rank stands above the next only through the rank bands, so a row a box hangs low in
// keeps the next row clear of it; old scenes place some rows a little higher.
// v27: a part of the network that names no boundary gets a guessed upstream instead of one row.
// v28: the links are numbered by what they say, not where they are listed, so a source that lists
// them in another order on each sync draws the same; old scenes broke some ties by list order.
// v29: external and cloud nodes are the top ahead of where cables meet virtual links, and a VM on
// a host no line reaches is drawn; old scenes put a NetBox's transits at the bottom.
// v32: the drawing reads the order a person chose (`drawing.order`) from the model, as the Editor
// does; old scenes of a model with an order ignored it.
// v33: the design layer folded into the configuration (ports, plugs, cables, products,
// terminations) and the observation record left the model.
/**
 * Bumped whenever the resolved graph or the baked scene would read differently from the same
 * inputs, so a cached bake is recomputed. 34: the graph carries no identity, provenance,
 * attachments or entity ids any more; they are the record kept beside it (`record_json`), and the
 * attributes a device is recognized by are the configuration's. An artifact without a record
 * cannot serve the mapping, so older ones are rebaked.
 */
// 37: a place is stacked under another only when it hangs from it or is already entered below it,
// and a line into a box deep in a group drawn on its own no longer moves the whole group.
// 38: lines are drawn a step and a half wide per decade of speed, not one stroke.
// 39: lines are drawn two strokes and a half wide per decade of speed, not a stroke and a half.
// 40: lines straight across between two level boxes stay straight where the boxes' middles cannot
// stand level too, and lines bent between two boxes turn in an order that crosses nothing.
// 41: two linked devices as far from the top are put one above the other by device tier, the top
// is guessed once per cabled part, groups are drawn in the one pass (no leaf group solved on its
// own), ports stand about the middle of their edge.
// 42: a switch stands centred over its access points (a fan head's uplink pulls weakly, and a
// box is held straight to the middle of what it hands over to, not the first).
// 43: two lines between the same two boxes stand in one order at both ends, so they do not cross.
// 44: a node's and a port's entity is the one the merge clustered them by, not looked up again,
// so a node known by nothing but its source's id keeps its entity.
// 45: every element is named by its entity before it is drawn, not renamed afterwards; the drawing's
// ties break on those ids, so a drawing can move slightly, and it no longer moves between bakes.
// 46: a bake keeps the merged model and its record (the graph is drawn from the model when read);
// an artifact holding a graph instead cannot be read.
// 47: the model kept is the whole merged one, a node the display hides included, and a node the
// project writes at a device's old address no longer takes the device's entity.
// 48: a line a record and an observation put on different ports between the same two devices is
// drawn once, as observed, instead of twice.
/**
 * Bumped whenever registration would give stored contributions entities they lack, so the startup
 * backfill registers them again (adopt-or-mint is idempotent). 2: a line whose end names no port is
 * keyed by that end's node, so lines to devices nobody wrote the port of get an entity, and what is
 * mapped to them is kept.
 */
const REGISTRY_BACKFILL_VERSION = '2'

const RESOLVER_VERSION = 48

/** Persisted resolved-graph artifact row (Phase 3 materialization). */
interface ResolvedGraphRow {
  topology_id: string
  model_json: string
  record_json: string
  scene_json: string
  built_revision: number
  resolver_version: number
  computed_at: number
}

/**
 * Does a link endpoint's port correspond to the given interface name? Matches
 * the port id (the port's name IS its interface name), its full `interfaceName`,
 * or its label — so a legacy link mapping can recover which endpoint it
 * monitored from the interface alone.
 */
function endpointMatchesInterface(
  nodeById: ReadonlyMap<string, Node>,
  endpoint: { node: string; port: string },
  iface: string,
): boolean {
  if (endpoint.port === iface) return true
  const port = nodeById.get(endpoint.node)?.ports?.find((p) => p.id === endpoint.port)
  if (!port) return false
  if (port.interfaceName === iface) return true
  const label = Array.isArray(port.label) ? port.label[0] : port.label
  return label === iface
}

type NodeObservationEntry = NonNullable<ObservationLayer['nodes']>[string]

/** The fields of an overlay node that only say which device it is, not what the operator claims. */
const ANCHOR_NODE_FIELDS = new Set(['id', 'label', 'address', 'sysName', 'chassisId', 'mac'])

/**
 * Whether an overlay node claims nothing once its bindings are gone: no configuration beyond its
 * id and the attributes that anchor it to a device (address, sysName, chassisId, mac), and an
 * observation that only anchors it (presence, a source's ids, anchor-only ports). `presence` is
 * allowed so a binding-anchor node stays droppable once its binding is cleared.
 */
function isPureEmptyOverlay(
  node: { id: string; label?: string },
  observed: NodeObservationEntry | undefined,
  overlay: SourceNetwork,
): boolean {
  if (Object.keys(node).some((k) => !ANCHOR_NODE_FIELDS.has(k))) return false
  if ((node.label ?? '').trim() !== '') return false
  if (overlay.drawing?.nodes?.[node.id]) return false
  const ALLOWED = new Set(['presence', 'vendorIds', 'ports'])
  for (const [k, v] of Object.entries(observed ?? {})) {
    if (ALLOWED.has(k)) continue
    if (Array.isArray(v) ? v.length > 0 : v !== undefined && v !== null) return false
  }
  return Object.values(observed?.ports ?? {}).every(isPureEmptyOverlayPort)
}

/** A port observation that only anchors the port (its source's ifIndex), claiming nothing. */
function isPureEmptyOverlayPort(port: object): boolean {
  return Object.entries(port).every(
    ([k, v]) => k === 'ifIndex' || v === undefined || (Array.isArray(v) && v.length === 0),
  )
}

const hasMetricsBinding = (atts: readonly Attachment[] | undefined): boolean =>
  (atts ?? []).some((a) => a.kind === 'metrics-binding')

/** Whether the overlay still carries a metrics-binding attachment on a node or a port. */
function overlayHasMetricsBinding(overlay: SourceNetwork | null): boolean {
  return Object.values(overlay?.observation?.nodes ?? {}).some(
    (o) =>
      hasMetricsBinding(o.attachments) ||
      Object.values(o.ports ?? {}).some((p) => hasMetricsBinding(p.attachments)),
  )
}

function emptyToUndef<T>(arr: T[]): T[] | undefined {
  return arr.length > 0 ? arr : undefined
}

/**
 * `updateMapping` result: the updated topology, plus how many mapping entries
 * could NOT be persisted because their element carries no stable entity id to
 * key on (node: no entityId; link: no endpoint-derived entityId). Returned so
 * callers stop reporting a clean success when part of the mapping was silently
 * dropped — the UI surfaces a warning.
 */
export interface UpdateMappingResult {
  topology: Topology | null
  skipped: { nodes: number; links: number }
}

/**
 * A source's composition for one topology. node/link contribution are per-source
 * (how THIS source behaves here); `closeScope` is derived from the TOPOLOGY's
 * scope policy (which source's regions close the world) — see computeScopeSources.
 */
interface SourceMode {
  nodeContribution: NodeContribution
  linkContribution: LinkContribution
  closeScope: boolean
}

/**
 * Read entity_element rows for a (topology, source) pair and return them as the
 * `entities` object expected by SourceSnapshot. Entity ids are alias-resolved so
 * merge tombstones are transparent to the resolver.
 *
 * Returns `undefined` when no rows exist (source has never been registered, e.g.
 * old data before migration 030) — resolve() degrades to pure identity-key
 * clustering in that case.
 */
function readEntityElements(
  topologyId: string,
  sourceId: string,
  db: Database,
): SourceSnapshot['entities'] | undefined {
  const rows = db
    .query<{ kind: string; local_id: string; entity_id: string }, [string, string]>(
      'SELECT kind, local_id, entity_id FROM entity_element WHERE topology_id = ? AND source_id = ?',
    )
    .all(topologyId, sourceId)

  if (rows.length === 0) return undefined

  const nodes: Record<string, string> = {}
  const ports: Record<string, string> = {}
  for (const row of rows) {
    // Alias-resolve so a merged entity's old id transparently points to the survivor.
    const resolved = resolveEntityAlias(asEntityId(row.entity_id), db)
    if (row.kind === 'node') {
      nodes[row.local_id] = resolved
    } else if (row.kind === 'port') {
      ports[row.local_id] = resolved
    }
  }
  return { nodes, ports }
}

/**
 * Apply a source's composition to its built contribution before it enters
 * resolve(): anchor its nodes (node_contribution='anchor'), anchor its links
 * (link_contribution='update'), and/or mark its regions `scope:'closed'` (this
 * source is the topology's scope definer). All-default is a no-op. Never mutates
 * input.
 */
function applySourceMode(source: SourceNetwork, mode: SourceMode): SourceNetwork {
  const anchorNodes = mode.nodeContribution === 'anchor'
  const anchorLinks = mode.linkContribution === 'update'
  if (!anchorNodes && !anchorLinks && !mode.closeScope) return source
  const observed = source.observation
  // A link's layers are keyed by its id, so an anchored link without one is given one.
  const links = anchorLinks
    ? source.network.links.map((l, i) => (l.id ? l : { ...l, id: `__link_${i}` }))
    : source.network.links
  const groupIds: string[] = []
  const walk = (groups: SourceNetwork['network']['groups']) => {
    for (const g of groups ?? []) {
      groupIds.push(g.id)
      walk(g.groups)
    }
  }
  walk(source.network.groups)
  return {
    ...source,
    network: { ...source.network, links },
    observation: {
      ...observed,
      ...(anchorNodes && {
        nodes: Object.fromEntries(
          source.network.nodes.map((n) => [
            n.id,
            { ...observed?.nodes?.[n.id], presence: 'anchor' as const },
          ]),
        ),
      }),
      ...(anchorLinks && {
        links: Object.fromEntries(
          links.flatMap((l) =>
            l.id ? [[l.id, { ...observed?.links?.[l.id], presence: 'anchor' as const }]] : [],
          ),
        ),
      }),
      ...(mode.closeScope &&
        groupIds.length > 0 && {
          groups: Object.fromEntries(
            groupIds.map((id) => [id, { ...observed?.groups?.[id], scope: 'closed' as const }]),
          ),
        }),
    },
  }
}

/**
 * Error information when a topology fails to parse or layout
 */
interface TopologyParseError {
  id: string
  name: string
  phase: 'parse' | 'layout'
  message: string
  timestamp: number
}

/**
 * Parsed topology with layout and metrics ready for rendering
 */
export interface ParsedTopology {
  id: string
  name: string
  /**
   * The whole merged network, named by the registry's entities: what the sources and the project
   * agree on, the attributes a device is recognized by among it, a node the display hides
   * included. With the record, what a bake keeps.
   */
  model: NetworkModel
  /**
   * What the merge said of each element, keyed by the model's element ids: provenance,
   * attachments, a source's own ids, entity ids. The model and the graph carry none of it.
   */
  record: ResolvedRecord
  /** The model as the display shows it (`shownModel`), drawn as a graph for the web UI. */
  graph: NetworkGraph
  /** What the drawing engine made of the model: where every box and line stands. */
  scene: DrawingScene
  metrics: MetricsData
  metricsSourceId?: string
  mapping?: MetricsMapping
  /** Served from an artifact older than the current composition revision —
   *  a background bake is (re)building the fresh one. */
  stale?: boolean
}

/** What the derive worker sends back (apps/server/api/src/services/derive-worker.ts). */
export interface DeriveResult {
  /** The whole merged model, every element named by its registry entity. */
  model: NetworkModel
  scene: DrawingScene
  /** The merge's record, keyed by the model's element ids. */
  observation: ObservationLayer
  /** The registry entity of each element; every element is already named by it. */
  entities: ResolvedEntities
}

export class TopologyService {
  private db: Database
  private cache: Map<string, ParsedTopology> = new Map()
  private renderCache: Map<string, object> = new Map()
  private errorCache: Map<string, TopologyParseError> = new Map()
  private topologySources: TopologySourcesService
  /**
   * Optional hook called after a mapping write (updateMapping, reassignOrphan,
   * discardOrphan). Injected by server.ts to poke the poll scheduler so the
   * new binding is reflected in live metrics without a full poll-interval wait.
   * topology.ts must NOT import server.ts — the hook is injected from outside.
   */
  private onMappingWritten: ((topologyId: string) => void) | null = null
  /**
   * In-memory per-topology counter bumped on every mapping write
   * (`invalidateMappingCache`). The share SSE stream includes this so shared
   * viewers can detect mapping changes (e.g. bandwidth-override edits) that do
   * NOT bump `composition_revision` — and refetch the graph to see the new
   * bandwidth display. Pure in-memory: resets on restart (viewers do a one-time
   * refetch at that point anyway). See Item 4 of #569.
   */
  private mappingVersions: Map<string, number> = new Map()

  constructor() {
    this.db = getDatabase()
    this.topologySources = new TopologySourcesService()
  }

  /**
   * Register a callback to be called after every mapping write.
   * Called by server.ts to wire the poll-scheduler poke (Item 3, #569).
   * The callback must not throw; any error is logged and swallowed.
   */
  setMappingWriteHook(fn: (topologyId: string) => void): void {
    this.onMappingWritten = fn
  }

  /**
   * Optional hook fired when a topology is created or deleted. Injected by
   * server.ts to register/unregister the topology with the poll scheduler —
   * without this, a topology created AFTER startup never enters the polling
   * loop (the scheduler seeds its state map once at start()). Same injection
   * pattern as the mapping-write hook: topology.ts must not import server.ts.
   */
  private onTopologyLifecycle: ((topologyId: string, event: 'created' | 'deleted') => void) | null =
    null

  setTopologyLifecycleHook(fn: (topologyId: string, event: 'created' | 'deleted') => void): void {
    this.onTopologyLifecycle = fn
  }

  private fireTopologyLifecycle(topologyId: string, event: 'created' | 'deleted'): void {
    try {
      this.onTopologyLifecycle?.(topologyId, event)
    } catch (err) {
      console.error('[TopologyService] lifecycle hook failed:', err)
    }
  }

  /**
   * Create-and-attach a new Manual data source to a topology, plus
   * record an empty initial observation so the editor opens on a
   * blank canvas rather than 404 / null.
   *
   * Public — invoked by the `POST /api/topologies/:id/sources` endpoint
   * when the body is `{ type: 'manual' }`. Manual is fully uniform: no
   * cardinality limit, so this can run more than once per topology.
   */
  async attachManualSource(
    topologyId: string,
    purpose: 'topology' | 'metrics' = 'topology',
  ): Promise<{ dataSourceId: string }> {
    const now = timestamp()
    const dsId = await generateId()
    // Manual has no connection config and no seeded content: its authored graph
    // is a topology_observations snapshot recorded by the editor's first save.
    // Until then there's no observation → resolve treats authored as empty (blank
    // canvas). Config is `{}` like any source with nothing to configure.
    this.db
      .prepare(
        `INSERT INTO data_sources (id, name, type, config_json, status, fail_count, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(dsId, 'Manual', 'manual', '{}', 'connected', 0, now, now)
    await this.topologySources.add(topologyId, {
      dataSourceId: dsId,
      purpose,
      syncMode: 'manual',
    })
    this.clearCacheEntry(topologyId)
    return { dataSourceId: dsId }
  }

  /** Get all topologies from the database (shells only). */
  list(): Topology[] {
    const rows = this.db.query('SELECT * FROM topologies ORDER BY name ASC').all() as TopologyRow[]
    return rows.map((row) => this.withScope(rowToTopology(row)))
  }

  /** Get a single topology shell by ID. */
  get(id: string): Topology | null {
    const row = this.db.query('SELECT * FROM topologies WHERE id = ?').get(id) as
      | TopologyRow
      | undefined
    return row ? this.withScope(rowToTopology(row)) : null
  }

  /** Get a topology shell by name. */
  getByName(name: string): Topology | null {
    const row = this.db.query('SELECT * FROM topologies WHERE name = ?').get(name) as
      | TopologyRow
      | undefined
    return row ? this.withScope(rowToTopology(row)) : null
  }

  /** Read the topology's scope criteria into a ScopeFilter. */
  readScopeCriteria(topologyId: string): ScopeFilter {
    const rows = this.db
      .query('SELECT kind, attr, key, value FROM topology_scope_criteria WHERE topology_id = ?')
      .all(topologyId) as ScopeCriterionRow[]
    const include: MembershipCriterion[] = []
    const exclude: MembershipCriterion[] = []
    for (const r of rows) {
      const crit: MembershipCriterion = {
        attr: r.attr as MembershipCriterion['attr'],
        value: r.value,
        ...(r.key ? { key: r.key } : {}),
      }
      ;(r.kind === 'exclude' ? exclude : include).push(crit)
    }
    return { include, exclude }
  }

  /** Fill a topology's `scope` from its criteria rows. */
  private withScope(topology: Topology): Topology {
    topology.scope = this.readScopeCriteria(topology.id)
    return topology
  }

  /**
   * Replace the topology's scope criteria wholesale. Bumps the composition
   * revision so the resolved graph re-resolves under the new scope.
   */
  setScopeCriteria(topologyId: string, scope: ScopeFilter): Topology | null {
    if (!this.get(topologyId)) return null
    const now = timestamp()
    this.db.query('DELETE FROM topology_scope_criteria WHERE topology_id = ?').run(topologyId)
    const insert = this.db.query(
      `INSERT INTO topology_scope_criteria (id, topology_id, kind, attr, key, value, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    const write = (kind: 'include' | 'exclude', crit: MembershipCriterion): void => {
      insert.run(
        crypto.randomUUID(),
        topologyId,
        kind,
        crit.attr,
        crit.key ?? null,
        crit.value,
        now,
      )
    }
    for (const c of scope.include ?? []) write('include', c)
    for (const c of scope.exclude ?? []) write('exclude', c)
    this.clearCacheEntry(topologyId)
    return this.get(topologyId)
  }

  /** Set the topology-wide composition Mode (additive | enrichment). */
  setCompositionMode(topologyId: string, mode: Topology['compositionMode']): Topology | null {
    if (!this.get(topologyId)) return null
    this.db
      .query('UPDATE topologies SET composition_mode = ?, updated_at = ? WHERE id = ?')
      .run(mode, timestamp(), topologyId)
    this.clearCacheEntry(topologyId)
    return this.get(topologyId)
  }

  /**
   * Create a new topology shell. No sources, no content. Callers attach
   * Manual / NetBox / SNMP via `POST /topologies/:id/sources` afterwards.
   * Keeping create() to the topology shell only mirrors the structure:
   * Topology owns name + share state; sources own graph content. The metrics
   * mapping lives in `metrics_mapping` rows.
   */
  async create({ name }: TopologyInput): Promise<Topology> {
    const id = await generateId()
    const now = timestamp()

    // Shell only: sources are attached via topology_data_sources; the mapping
    // lives in metrics_mapping rows.
    this.db
      .prepare('INSERT INTO topologies (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)')
      .run(id, name, now, now)

    this.clearCacheEntry(id)

    const created = this.get(id)
    if (!created) throw new Error('Topology disappeared immediately after creation')
    this.fireTopologyLifecycle(id, 'created')
    return created
  }

  /**
   * Update a topology 's shell fields (name / mapping / source pointers).
   * Graph content is NOT updatable through this endpoint — it lives in
   * source observations and changes via
   * `POST /topologies/:id/sources/:sid/observation`.
   */
  async update(id: string, input: Partial<TopologyInput>): Promise<Topology | null> {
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
    // Source pointers + mapping_json columns are gone: sources live in
    // topology_data_sources; the mapping is set via updateMapping (metrics_mapping rows).

    if (updates.length > 0) {
      updates.push('updated_at = ?')
      values.push(timestamp())
      values.push(id)
      this.db.query(`UPDATE topologies SET ${updates.join(', ')} WHERE id = ?`).run(...values)
    }

    this.clearCacheEntry(id)

    return this.get(id)
  }

  /**
   * Set the topology's scope policy (composition). `scopeSourceId` is only
   * meaningful for `scopeMode === 'closed'`; it's cleared otherwise. Bumps the
   * composition revision (via clearCacheEntry) so the resolved graph re-resolves.
   */
  setScope(id: string, scopeMode: ScopeMode, scopeSourceId?: string): Topology | null {
    const existing = this.get(id)
    if (!existing) return null
    const sourceId = scopeMode === 'closed' ? (scopeSourceId ?? null) : null
    this.db
      .query(
        'UPDATE topologies SET scope_mode = ?, scope_source_id = ?, updated_at = ? WHERE id = ?',
      )
      .run(scopeMode, sourceId, timestamp(), id)
    this.clearCacheEntry(id)
    return this.get(id)
  }

  /**
   * Update the metrics mapping for a topology. The mapping is stored as plain
   * `metrics_mapping` rows keyed by stable ENTITY id (Phase 2): the identity
   * anchoring machinery is gone — the entity registry already did the identity
   * matching at ingest, so the server just translates the element-keyed wire
   * shape to entity ids using the entityId-stamped resolved graph and upserts
   * one row per mapped element. Holds EXACTLY the given mapping for this metrics
   * source (a full replace, so clearing an entry removes its row).
   *
   * `opts.sourceId` — write rows under this specific metrics source instead of
   * the default first source (Wave B-3, #569). Must be an ATTACHED
   * `metrics`-purpose source of the topology; an unrecognised id signals
   * `error: 'invalidSource'` in the result so the route can return 400. When
   * omitted the first source is used (backward compatible).
   *
   * Returns the updated topology AND the count of entries that couldn't be
   * persisted because their element carries no stable entity id (see
   * `UpdateMappingResult`) so the route/UI can warn instead of reporting a clean
   * success when part of the mapping was dropped.
   */
  async updateMapping(
    id: string,
    mapping: MetricsMapping,
    opts?: { sourceId?: string },
  ): Promise<UpdateMappingResult & { error?: 'invalidSource' | 'noMetricsSource' }> {
    const noneSkipped = { nodes: 0, links: 0 }
    const existing = this.get(id)
    if (!existing) return { topology: null, skipped: noneSkipped }

    // Resolve which metrics source to write under (Wave B-3, #569).
    let sourceId: string | undefined
    if (opts?.sourceId) {
      // Validate: must be an attached metrics source for this topology.
      const attached = this.topologySources.listByPurpose(id, 'metrics')
      const found = attached.find((s) => s.dataSourceId === opts.sourceId)
      if (!found) return { topology: null, skipped: noneSkipped, error: 'invalidSource' }
      sourceId = opts.sourceId
    } else {
      sourceId = this.metricsSourceIdFor(id)
    }

    const parsed = await this.getParsed(id)
    // Refuse to key against an unresolved graph: with no stamped entity ids to
    // translate against, EVERY entry would be dropped. A transient resolve
    // failure must not wipe the mapping.
    if (!parsed) {
      throw new Error(
        'cannot resolve topology graph; refusing to update mapping (would drop entries)',
      )
    }
    // Without a metrics source there's nowhere to bind (and nothing to poll).
    // A non-empty write MUST fail loudly — a 200 that persisted nothing is the
    // silent-loss class this API exists to prevent. An empty mapping (clear)
    // stays a no-op success: there is nothing to delete.
    if (!sourceId) {
      const wantsWrite =
        Object.values(mapping.nodes ?? {}).some((nm) => nm.hostId || nm.hostName) ||
        Object.values(mapping.links ?? {}).some(
          (lm) => lm.monitoredNodeId || lm.bandwidth !== undefined,
        )
      if (wantsWrite) {
        return { topology: this.get(id), skipped: noneSkipped, error: 'noMetricsSource' }
      }
      return { topology: this.get(id), skipped: noneSkipped }
    }

    const skipped = this.writeMappingRows(id, sourceId, mapping, parsed.graph, parsed.record)
    if (skipped.nodes > 0 || skipped.links > 0) {
      // Surface dropped entries rather than silently losing them (no-silent-caps):
      // an element with no stamped entity id (its identity didn't resolve in the
      // registry) has no stable key to store the mapping against. The count rides
      // back on the result so the UI can warn (not just this log).
      console.warn(
        `[Mapping] topology ${id}: skipped ${skipped.nodes} node + ${skipped.links} link mapping entr(ies) lacking a stable entity id`,
      )
    }
    // The mapping is NOT part of the baked resolved artifact — it is re-derived
    // from these rows on every read. So only drop the RAM caches (so the next
    // read rebuilds the mapping from the fresh rows); do NOT bump the composition
    // revision, which would needlessly re-run the multi-minute resolve + layout.
    this.invalidateMappingCache(id)
    return { topology: this.get(id), skipped }
  }

  /**
   * Patch a single link mapping in-place — the per-link analogue of the
   * per-node PATCH. Reads the current mapping, REPLACES the entry for just
   * `linkId` with the given fields (matching per-node PATCH semantics: the
   * client always sends the full desired state, and JSON drops cleared
   * fields), and persists via writeMappingRows — the same entity-keyed write
   * as updateMapping.
   *
   * `linkMapping` null or empty-like (no monitoredNodeId/interface/bandwidth)
   * clears the entry. Same sourceId semantics as updateMapping. Returns the
   * updated topology, the entry as written (null when cleared), and the
   * writeMappingRows skip counts — a non-zero skip after a non-empty patch
   * means THIS entry couldn't be anchored (no stable entity id), because
   * every pre-existing entry read back from rows has one by construction.
   */
  async patchLinkMapping(
    id: string,
    linkId: string,
    linkMapping: {
      monitoredNodeId?: string
      interface?: string
      bandwidth?: number
    } | null,
    opts?: { sourceId?: string },
  ): Promise<
    UpdateMappingResult & {
      linkMapping?: LinkMetricsMapping | null
      error?: 'invalidSource' | 'noMetricsSource'
    }
  > {
    const noneSkipped = { nodes: 0, links: 0 }
    const existing = this.get(id)
    if (!existing) return { topology: null, skipped: noneSkipped }

    // Resolve which metrics source to write under.
    let sourceId: string | undefined
    if (opts?.sourceId) {
      const attached = this.topologySources.listByPurpose(id, 'metrics')
      const found = attached.find((s) => s.dataSourceId === opts.sourceId)
      if (!found) return { topology: null, skipped: noneSkipped, error: 'invalidSource' }
      sourceId = opts.sourceId
    } else {
      sourceId = this.metricsSourceIdFor(id)
    }

    const parsed = await this.getParsed(id)
    if (!parsed) {
      throw new Error('cannot resolve topology graph; refusing to patch link mapping')
    }

    const isEmpty =
      !linkMapping ||
      (!linkMapping.monitoredNodeId && !linkMapping.interface && !linkMapping.bandwidth)

    // Without a metrics source there's nowhere to bind. A non-empty patch MUST
    // fail loudly (never a 200 that persisted nothing); an empty patch (delete)
    // stays a no-op success — there is nothing to delete.
    if (!sourceId) {
      if (!isEmpty) {
        return { topology: this.get(id), skipped: noneSkipped, error: 'noMetricsSource' }
      }
      return { topology: this.get(id), skipped: noneSkipped, linkMapping: null }
    }

    // Build this source's current mapping, then replace the single-link entry.
    // The priority-merged compatibility view may contain another plugin's host
    // ids and must never be written back under this source.
    const sourceMapping = this.buildMappingsBySource(id, parsed.graph, parsed.record).get(sourceId)
    const current: MetricsMapping = {
      nodes: { ...(sourceMapping?.nodes ?? {}) },
      links: { ...(sourceMapping?.links ?? {}) },
    }
    let written: LinkMetricsMapping | null = null
    if (isEmpty) {
      delete current.links[linkId]
    } else {
      const next: LinkMetricsMapping = {
        ...(linkMapping.monitoredNodeId !== undefined
          ? { monitoredNodeId: linkMapping.monitoredNodeId }
          : {}),
        ...(linkMapping.interface !== undefined ? { interface: linkMapping.interface } : {}),
        ...(linkMapping.bandwidth !== undefined ? { bandwidth: linkMapping.bandwidth } : {}),
      }
      written = next
      current.links[linkId] = next
    }

    const skipped = this.writeMappingRows(id, sourceId, current, parsed.graph, parsed.record)
    this.invalidateMappingCache(id)
    return { topology: this.get(id), skipped, linkMapping: written }
  }

  /**
   * Delete all metrics_mapping rows of a given kind for this topology.
   * Optional `sourceId` restricts to a specific metrics source.
   * Returns the number of deleted rows.
   */
  deleteMappingByKind(
    id: string,
    kind: 'node' | 'link',
    opts?: { sourceId?: string },
  ): { deleted: number; error?: 'invalidSource' } {
    if (!this.get(id)) return { deleted: 0 }

    if (opts?.sourceId) {
      const attached = this.topologySources.listByPurpose(id, 'metrics')
      const found = attached.find((s) => s.dataSourceId === opts.sourceId)
      if (!found) return { deleted: 0, error: 'invalidSource' }
      const result = this.db
        .query('DELETE FROM metrics_mapping WHERE topology_id = ? AND kind = ? AND source_id = ?')
        .run(id, kind, opts.sourceId)
      if (result.changes > 0) this.invalidateMappingCache(id)
      return { deleted: result.changes }
    }

    const result = this.db
      .query('DELETE FROM metrics_mapping WHERE topology_id = ? AND kind = ?')
      .run(id, kind)
    if (result.changes > 0) this.invalidateMappingCache(id)
    return { deleted: result.changes }
  }

  /**
   * Replace this metrics source's `metrics_mapping` rows so they hold EXACTLY the
   * given element-keyed mapping. Each element id is translated to its stable
   * entity id via the entityId-stamped resolved graph; entries whose element has
   * no entity id (unresolved identity) are skipped + counted. One transaction:
   * delete this source's rows, then upsert the survivors.
   */
  private writeMappingRows(
    topologyId: string,
    sourceId: string,
    mapping: MetricsMapping,
    graph: NetworkGraph,
    record: ResolvedRecord,
  ): { nodes: number; links: number } {
    // Entity ids by element: a node by its id, a link by its mapping key (link.id || `link-${i}`),
    // matching the rest of the server so the wire shape round-trips.
    const nodeEntity = (nodeId: string): EntityId | undefined => record.entities.nodes[nodeId]
    const linkEntity = (linkKey: string): EntityId | undefined => record.entities.links[linkKey]

    const skipped = { nodes: 0, links: 0 }
    const now = timestamp()
    const upsert = this.db.query(
      `INSERT OR REPLACE INTO metrics_mapping
         (topology_id, entity_id, kind, source_id, payload_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    const run = this.db.transaction(() => {
      // A temporarily missing device must not forget an explicit opt-out when
      // an unrelated mapping is edited while it is absent.
      const suppressed = this.db
        .query(
          "SELECT entity_id, kind FROM metrics_mapping WHERE topology_id = ? AND source_id = ? AND payload_json = '{}'",
        )
        .all(topologyId, sourceId) as { entity_id: string; kind: string }[]
      this.db
        .query('DELETE FROM metrics_mapping WHERE topology_id = ? AND source_id = ?')
        .run(topologyId, sourceId)
      for (const row of suppressed)
        upsert.run(topologyId, row.entity_id, row.kind, sourceId, '{}', now, now)
      for (const [nodeId, nm] of Object.entries(mapping.nodes ?? {})) {
        if (!nm.hostId && !nm.hostName) continue
        const entityId = nodeEntity(nodeId)
        if (!entityId) {
          skipped.nodes++
          continue
        }
        upsert.run(topologyId, entityId, 'node', sourceId, JSON.stringify(nm), now, now)
      }
      for (const [linkKey, lm] of Object.entries(mapping.links ?? {})) {
        // An entry carrying no fields at all says nothing worth a row. Anything
        // else IS persisted: a pure bandwidth override drives weathermap lane
        // scaling with no poll binding, and a partial edit (interface picked,
        // node not yet) must survive a reload — dropping either silently lost
        // the operator's input.
        if (!lm.monitoredNodeId && !lm.interface && lm.bandwidth === undefined) continue
        const entityId = linkEntity(linkKey)
        if (!entityId) {
          skipped.links++
          continue
        }
        // Persist the monitored node by its STABLE entity id, never the element
        // id: resolved element ids change across the Phase 3 flip, so a stored
        // element id would dangle after an upgrade (the poller would look it up
        // in mapping.nodes and miss). `buildMapping` re-derives the current
        // element id from this on read.
        //
        // Fix 3 (#547): if the monitored node has no entityId at write time, skip
        // the row and count it as skipped rather than writing a doomed row whose
        // legacy fallback can never resolve post-flip.
        let monitoredNodeEntityId: EntityId | undefined
        if (lm.monitoredNodeId) {
          monitoredNodeEntityId = nodeEntity(lm.monitoredNodeId)
          if (!monitoredNodeEntityId) {
            skipped.links++
            continue
          }
        }
        const stored: StoredLinkMapping = {
          ...(monitoredNodeEntityId ? { monitoredNodeEntityId } : {}),
          ...(lm.interface !== undefined ? { interface: lm.interface } : {}),
          ...(lm.bandwidth !== undefined ? { bandwidth: lm.bandwidth } : {}),
        }
        upsert.run(topologyId, entityId, 'link', sourceId, JSON.stringify(stored), now, now)
      }
      // Explicit removal of a source-provided default is a durable opt-out.
      // Empty payloads are tombstones, so the next sync cannot restore it.
      const defaults = deriveMapping(graph, record.observation, new Set([sourceId]))
      for (const nodeId of Object.keys(defaults.nodes)) {
        const chosen = mapping.nodes[nodeId]
        const entityId = nodeEntity(nodeId)
        if (entityId && !chosen?.hostId && !chosen?.hostName)
          upsert.run(topologyId, entityId, 'node', sourceId, '{}', now, now)
      }
      for (const linkId of Object.keys(defaults.links)) {
        const chosen = mapping.links[linkId]
        const entityId = linkEntity(linkId)
        if (
          entityId &&
          !chosen?.monitoredNodeId &&
          !chosen?.interface &&
          chosen?.bandwidth === undefined
        )
          upsert.run(topologyId, entityId, 'link', sourceId, '{}', now, now)
      }
    })
    run()
    return skipped
  }

  /** The metrics data source id for a topology (first m2m purpose='metrics'). */
  private metricsSourceIdFor(topologyId: string): string | undefined {
    return this.topologySources.listByPurpose(topologyId, 'metrics')[0]?.dataSourceId
  }

  /**
   * Drop only the RAM caches for a topology WITHOUT bumping the composition
   * revision. Used after a mapping edit: the mapping is re-derived from
   * `metrics_mapping` rows on every read (it is not part of the baked resolved
   * artifact), so the next `getParsed` rehydrates the same fresh artifact and
   * rebuilds the mapping from the new rows — no resolve, no layout re-run.
   */
  private invalidateMappingCache(id: string): void {
    this.cache.delete(id)
    this.renderCache.delete(id)
    this.errorCache.delete(id)
    // Bump the in-memory mapping version so the share SSE stream can signal
    // shared viewers to refetch (Item 4, #569).
    this.mappingVersions.set(id, (this.mappingVersions.get(id) ?? 0) + 1)
    // Poke the poll scheduler so the new binding is reflected in live metrics
    // without waiting a full poll interval (Item 3, #569). The hook is
    // injected by server.ts; a missing hook is a no-op (e.g. in tests).
    try {
      this.onMappingWritten?.(id)
    } catch (err) {
      console.error('[TopologyService] onMappingWritten hook threw:', err)
    }
  }

  /**
   * Current in-memory mapping version for a topology. Starts at 0 and is
   * incremented on every mapping write. The share SSE stream sends this so
   * shared viewers can detect mapping-only changes (e.g. bandwidth overrides)
   * that do not bump `composition_revision` (Item 4, #569).
   */
  mappingVersionOf(id: string): number {
    return this.mappingVersions.get(id) ?? 0
  }

  /**
   * One-shot cleanup used by the mapping backfill: remove every `metrics-binding`
   * attachment from the project overlay (both node and port scope), since the
   * mapping now lives in `metrics_mapping` rows and the binding attachments are
   * no longer read. Pure-anchor overlay nodes/ports that existed ONLY to host a
   * binding are dropped (no remaining human claim). No-op when the overlay has no
   * binding attachments, so it never needlessly rewrites (and re-bakes) an overlay.
   */
  private async stripOverlayMetricsBindings(topologyId: string): Promise<void> {
    const overlay = this.readProjectOverlay(topologyId)
    if (!overlay || !overlayHasMetricsBinding(overlay)) return

    const withoutBinding = (atts: readonly Attachment[] | undefined): Attachment[] =>
      (atts ?? []).filter((a) => a.kind !== 'metrics-binding')
    const observed: Record<string, NodeObservationEntry> = {}
    for (const [id, o] of Object.entries(overlay.observation?.nodes ?? {})) {
      const written = overlay.network.nodes.find((n) => n.id === id)?.ports
      // Drop overlay ports left with nothing but what anchors them.
      const ports = Object.fromEntries(
        Object.entries(o.ports ?? {}).flatMap(([name, p]) => {
          const { attachments: _oldAttachments, ...portRest } = p
          const nextAttachments = emptyToUndef(withoutBinding(p.attachments))
          const next = {
            ...portRest,
            ...(nextAttachments !== undefined ? { attachments: nextAttachments } : {}),
          }
          // A port the overlay's configuration also describes (a label, connectors) stays.
          const described = written?.some((port) => port.name === name)
          return isPureEmptyOverlayPort(next) && !described ? [] : [[name, next]]
        }),
      )
      const { attachments: _oldNodeAttachments, ports: _oldPorts, ...nodeRest } = o
      const nextNodeAttachments = emptyToUndef(withoutBinding(o.attachments))
      observed[id] = {
        ...nodeRest,
        ...(nextNodeAttachments !== undefined ? { attachments: nextNodeAttachments } : {}),
        ...(Object.keys(ports).length > 0 ? { ports } : {}),
      }
    }
    // Then drop overlay nodes left with no claim.
    const nodes = overlay.network.nodes.filter(
      (n) => !isPureEmptyOverlay(n, observed[n.id], overlay),
    )
    const kept = new Set(nodes.map((n) => n.id))
    await this.writeProjectOverlay(topologyId, {
      ...overlay,
      network: { ...overlay.network, nodes },
      observation: {
        ...overlay.observation,
        nodes: Object.fromEntries(Object.entries(observed).filter(([id]) => kept.has(id))),
      },
    })
  }

  /**
   * One-shot migration of the legacy `mapping_json` blob into entity-keyed
   * `metrics_mapping` rows, then DROP the column (no-backcompat). Runs at startup,
   * guarded by a `settings` flag. Best-effort and audited: a topology that
   * fails to resolve is logged and the column is NOT dropped this run (retry
   * next start) so no mapping is lost before it's migrated.
   *
   * The column is created by migration 001 and can't be removed by a SQL
   * migration (those run before this code), so the drop is imperative here —
   * after the data is safely in rows.
   */
  async backfillMetricsBindings(): Promise<void> {
    const flag = this.db
      .query("SELECT value FROM settings WHERE key = 'metrics_bindings_backfilled'")
      .get() as { value: string } | undefined
    if (flag?.value === '1') return

    // If the column is already gone (e.g. a prior run dropped it but the flag
    // write was lost), there's nothing to migrate — just mark done.
    if (!this.columnExists('topologies', 'mapping_json')) {
      this.db
        .query(
          "INSERT OR REPLACE INTO settings (key, value) VALUES ('metrics_bindings_backfilled', '1')",
        )
        .run()
      return
    }

    const rows = this.db
      .query(
        "SELECT id, mapping_json FROM topologies WHERE mapping_json IS NOT NULL AND mapping_json != ''",
      )
      .all() as { id: string; mapping_json: string }[]
    let migrated = 0
    let failed = 0
    let lostEntries = 0
    for (const row of rows) {
      try {
        const mapping = JSON.parse(row.mapping_json) as MetricsMapping
        const originalCount =
          Object.keys(mapping.nodes ?? {}).length + Object.keys(mapping.links ?? {}).length
        // Re-apply through updateMapping → writes node + link metrics_mapping rows.
        await this.updateMapping(row.id, mapping)
        migrated++
        // Audit coverage: entries that couldn't be anchored (no metrics source,
        // or no node/port identity) don't survive as bindings. Under the project's
        // no-backcompat stance these are intentionally dropped — but log them so
        // it's never a SILENT loss.
        const after = (await this.getParsed(row.id))?.mapping
        const migratedCount =
          Object.keys(after?.nodes ?? {}).length + Object.keys(after?.links ?? {}).length
        if (migratedCount < originalCount) {
          const lost = originalCount - migratedCount
          lostEntries += lost
          console.warn(
            `[Backfill] topology ${row.id}: ${lost}/${originalCount} mapping entr(ies) could not be migrated to a binding (no metrics source or no identity to anchor) — dropped per no-backcompat`,
          )
        }
      } catch (err) {
        failed++
        console.warn(
          `[Backfill] metrics bindings for topology ${row.id}:`,
          err instanceof Error ? err.message : err,
        )
      }
    }

    if (failed === 0) {
      // Everything migrated → drop the column. Mark done ONLY if the drop
      // actually succeeded, so a failed drop retries next startup (re-running the
      // idempotent migration) instead of being silently left in place forever.
      let dropped = false
      try {
        this.db.query('ALTER TABLE topologies DROP COLUMN mapping_json').run()
        dropped = true
      } catch (err) {
        console.warn(
          '[Backfill] could not drop mapping_json column (will retry next start):',
          err instanceof Error ? err.message : err,
        )
      }
      if (dropped) {
        this.db
          .query(
            "INSERT OR REPLACE INTO settings (key, value) VALUES ('metrics_bindings_backfilled', '1')",
          )
          .run()
      }
    }
    if (migrated > 0 || failed > 0) {
      console.log(
        `[Backfill] metrics mapping → bindings: ${migrated} topolog(ies) migrated, ${failed} deferred, ${lostEntries} entr(ies) dropped (no-backcompat)`,
      )
    }
  }

  /** Whether a column exists on a table (PRAGMA table_info). */
  private columnExists(table: string, column: string): boolean {
    try {
      const cols = this.db.query(`PRAGMA table_info(${table})`).all() as { name: string }[]
      return cols.some((c) => c.name === column)
    } catch {
      return false
    }
  }

  /**
   * One-shot: mint entity_registry rows for every EXISTING contribution
   * (each topology source + the project overlay). Phase 1 only mints on the next
   * ingest, so a topology never re-synced since the registry landed has no
   * entities — and the Phase 2 mapping rows key on them. This retroactively
   * registers them (adopt-or-mint is idempotent). Because the stored resolved
   * artifacts predate these entities (their graphs carry no `entityId`), each
   * touched topology is invalidated so the next bake stamps them — required
   * before `backfillMetricsBindings` / `backfillMetricsMappingRows` translate a
   * mapping to entity ids. Runs at startup, settings-guarded.
   */
  async backfillEntityRegistry(): Promise<void> {
    const flag = this.db
      .query("SELECT value FROM settings WHERE key = 'entity_registry_backfilled'")
      .get() as { value: string } | undefined
    if (flag?.value === REGISTRY_BACKFILL_VERSION) return

    const rows = this.db
      .query('SELECT DISTINCT topology_id, source_id FROM contribution_source')
      .all() as { topology_id: string; source_id: string }[]
    const touched = new Set<string>()
    for (const r of rows) {
      try {
        adoptOrMintForGraph(r.topology_id, r.source_id, this.db)
        touched.add(r.topology_id)
      } catch (err) {
        console.warn(
          `[Backfill] entity registry for topology ${r.topology_id} / source ${r.source_id}:`,
          err instanceof Error ? err.message : err,
        )
      }
    }
    // Invalidate so the next bake re-stamps the resolved graphs with the entities.
    for (const t of touched) this.clearCacheEntry(t)
    this.db
      .query(
        "INSERT OR REPLACE INTO settings (key, value) VALUES ('entity_registry_backfilled', ?)",
      )
      .run(REGISTRY_BACKFILL_VERSION)
    if (rows.length > 0) {
      console.log(
        `[Backfill] entity registry: registered ${rows.length} contribution(s) across ${touched.size} topolog(ies)`,
      )
    }
  }

  /**
   * One-shot: migrate existing `metrics-binding` attachments (the pre-Phase-2
   * mapping representation) into `metrics_mapping` rows keyed by entity id, then
   * strip the binding attachments so nothing reads them anymore. For each
   * topology whose overlay still carries binding attachments, force a fresh
   * resolve (so the graph is entityId-stamped), derive the element-keyed mapping
   * from the folded bindings, translate it to rows, then remove the bindings.
   * Best-effort and settings-guarded: a topology that can't resolve this run is
   * deferred (flag not set) so its mapping is never lost before migration.
   */
  async backfillMetricsMappingRows(): Promise<void> {
    const flag = this.db
      .query("SELECT value FROM settings WHERE key = 'metrics_mapping_rows_backfilled'")
      .get() as { value: string } | undefined
    if (flag?.value === '1') return

    const topos = this.db.query('SELECT id FROM topologies').all() as { id: string }[]

    let migrated = 0
    let failed = 0
    for (const { id } of topos) {
      try {
        if (!overlayHasMetricsBinding(this.readProjectOverlay(id))) continue // nothing to migrate
        const sourceId = this.metricsSourceIdFor(id)
        const parsed = await this.getParsed(id)
        if (!parsed) {
          // Can't resolve now → don't strip, don't mark done; retry next start.
          failed++
          continue
        }
        const activeSourceIds = new Set(
          this.topologySources.listByPurpose(id, 'metrics').map((s) => s.dataSourceId),
        )
        const elementMapping = deriveMapping(
          parsed.graph,
          parsed.record.observation,
          activeSourceIds,
        )
        const hasEntries =
          Object.keys(elementMapping.nodes).length > 0 ||
          Object.keys(elementMapping.links).length > 0
        if (sourceId && hasEntries) {
          this.writeMappingRows(id, sourceId, elementMapping, parsed.graph, parsed.record)
          migrated++
        }
        // Stop reading/folding binding attachments: drop them from the overlay.
        await this.stripOverlayMetricsBindings(id)
      } catch (err) {
        failed++
        console.warn(
          `[Backfill] metrics mapping rows for topology ${id}:`,
          err instanceof Error ? err.message : err,
        )
      }
    }

    if (failed === 0) {
      this.db
        .query(
          "INSERT OR REPLACE INTO settings (key, value) VALUES ('metrics_mapping_rows_backfilled', '1')",
        )
        .run()
    }
    if (migrated > 0 || failed > 0) {
      console.log(
        `[Backfill] metrics bindings → mapping rows: ${migrated} topolog(ies) migrated, ${failed} deferred`,
      )
    }
  }

  /**
   * Delete a topology
   */
  delete(id: string): boolean {
    const result = this.db.query('DELETE FROM topologies WHERE id = ?').run(id)
    this.cache.delete(id)
    this.renderCache.delete(id)
    if (result.changes > 0) this.fireTopologyLifecycle(id, 'deleted')
    return result.changes > 0
  }

  /**
   * Enable sharing by generating a token
   */
  async share(id: string): Promise<string | null> {
    const existing = this.get(id)
    if (!existing) return null

    const { nanoid } = await import('nanoid')
    const token = nanoid(24)
    this.db
      .query('UPDATE topologies SET share_token = ?, updated_at = ? WHERE id = ?')
      .run(token, timestamp(), id)
    return token
  }

  /**
   * Disable sharing by clearing the token
   */
  unshare(id: string): boolean {
    const existing = this.get(id)
    if (!existing) return false

    this.db
      .query('UPDATE topologies SET share_token = NULL, updated_at = ? WHERE id = ?')
      .run(timestamp(), id)
    return true
  }

  /**
   * Get a topology by its share token
   */
  getByShareToken(token: string): Topology | null {
    const row = this.db.query('SELECT * FROM topologies WHERE share_token = ?').get(token) as
      | TopologyRow
      | undefined
    return row ? this.withScope(rowToTopology(row)) : null
  }

  /**
   * Get a parsed topology ready for rendering — WITHOUT computing in-request.
   *
   * Order: RAM cache → fresh artifact → (kick a background bake, wait briefly
   * so small topologies still feel synchronous) → STALE artifact marked
   * `stale: true` → null (first-ever bake, nothing to serve yet; the route
   * reports `deriving`). The heavy resolve+layout always runs in the
   * derivation Worker (see services/derivation.ts) — a minutes-long layout
   * must never block the serving event loop.
   */
  async getParsed(id: string): Promise<ParsedTopology | null> {
    // Check cache first
    const cache = this.cache.get(id)
    if (cache) {
      return cache
    }

    // If there's a cached error, skip re-parse (cleared on content update)
    if (this.errorCache.has(id)) {
      return null
    }

    const topology = this.get(id)
    if (!topology) {
      return null
    }

    // L2: a persisted resolved-graph artifact (survives restart / RAM eviction),
    // fresh = built from the CURRENT composition revision + resolver version.
    const fromArtifact = this.tryHydrateArtifact(topology)
    if (fromArtifact) {
      this.cache.set(id, fromArtifact)
      this.errorCache.delete(id)
      return fromArtifact
    }

    // Bake in the Worker. When WE just started the bake, wait a short grace
    // period so small topologies return their fresh result in this request
    // (tests + snappy UX). When a bake was already in flight, skip the wait —
    // a big layout means every request during it would otherwise idle the
    // full grace period before serving the same stale artifact.
    const alreadyBaking = isDeriving(id)
    const baking = kickDerivation(id, this)
    if (!alreadyBaking) {
      await Promise.race([
        baking,
        new Promise((resolveSleep) => setTimeout(resolveSleep, DERIVE_WAIT_MS)),
      ])
    }
    const baked = this.cache.get(id)
    if (baked) return baked
    if (this.errorCache.has(id)) return null

    // Still baking (or the bake landed for an already-moved revision): serve
    // the last-good artifact, stale. Viewers refresh when the bake lands.
    const staleParsed = this.tryHydrateArtifact(topology, { allowStale: true })
    if (staleParsed) {
      staleParsed.stale = true
      return staleParsed
    }
    return null
  }

  /** Whether a background bake is in flight for this topology. */
  deriving(id: string): boolean {
    return isDeriving(id)
  }

  /** Fire-and-forget bake — call after a sync so the artifact is ready before the next view. */
  precompute(id: string): void {
    void kickDerivation(id, this)
  }

  /**
   * The revision of the CONTENT currently served (the artifact's
   * built_revision, falling back to the composition revision when no artifact
   * exists). The share SSE stream sends this — viewers must refetch when the
   * served content changes (a bake landing), not when an input changes (the
   * stale artifact they already have would just be refetched).
   */
  servedRevisionOf(id: string): number {
    try {
      const row = this.db
        .query('SELECT built_revision AS r FROM topology_resolved_graph WHERE topology_id = ?')
        .get(id) as { r: number } | undefined
      if (row && typeof row.r === 'number') return row.r
    } catch {
      // fall through
    }
    return this.compositionRevisionOf(id)
  }

  /**
   * Finalize a Worker bake: compose the ParsedTopology (DB-backed bits — mapping,
   * source ids — happen here, not in the Worker), persist the artifact stamped
   * with the revision the bake STARTED from, and refresh the RAM caches when
   * that revision is still current.
   */
  completeDerivation(id: string, builtRevision: number, result: DeriveResult): void {
    const topology = this.get(id)
    if (!topology) return
    // The bake named every element by its registry entity before drawing (`derive`), so the
    // model, the scene and the record already carry those ids; nothing is renamed here.
    const parsed = this.parsedOf(
      topology,
      result.model,
      { observation: result.observation, entities: result.entities },
      result.scene,
    )
    // Persist even if the revision moved mid-bake: built_revision marks it
    // stale, and stale-but-newer beats the previous artifact for stale-serving.
    this.writeResolvedArtifact(topology, parsed, builtRevision)
    if (this.compositionRevisionOf(id) === builtRevision) {
      this.cache.set(id, parsed)
      this.renderCache.delete(id)
      this.errorCache.delete(id)
    }
  }

  /** Record a bake failure (only when the inputs haven't changed since it started). */
  recordDeriveError(id: string, builtRevision: number, message: string): void {
    const topology = this.get(id)
    if (!topology) return
    if (this.compositionRevisionOf(id) !== builtRevision) return
    const phase = message.includes('Invalid NetworkGraph') ? 'parse' : 'layout'
    this.errorCache.set(id, {
      id,
      name: topology.name,
      phase,
      message,
      timestamp: Date.now(),
    })
    console.error(
      `[TopologyService] Failed to derive topology "${topology.name}" (${id}):`,
      message,
    )
  }

  /**
   * Get a parsed topology by name
   */
  async getParsedByName(name: string): Promise<ParsedTopology | null> {
    const topology = this.getByName(name)
    if (!topology) {
      return null
    }
    return this.getParsed(topology.id)
  }

  /**
   * Gather the resolver inputs for a derivation bake — the DB-read half of the
   * old in-request parse. The compute half (resolve → display filter → icons →
   * layout) runs in the derive Worker (services/derive-worker.ts) so it never
   * blocks the serving event loop.
   *
   * The resolver consumes two DB-native pools, both read from the
   * contribution store (`contribution_*`):
   *   - the PROJECT OVERLAY (attachment_id NULL) — the operator's curation —
   *     fills the `authored` slot (top priority);
   *   - every attached source's contribution becomes a `SourceSnapshot` in
   *     `snapshots` — including an explicitly-added hand-drawn Manual source,
   *     which is just an ordinary source here (no special-casing).
   *
   * With no overlay, `authored` is an empty graph — the diagram is whatever the
   * attached sources produced.
   */
  collectDeriveInputs(topologyId: string): {
    project: SourceNetwork
    projectEntities?: SourceSnapshot['entities']
    linkEntities: Record<string, string>
    snapshots: SourceSnapshot[]
    scope?: ScopeFilter
  } | null {
    const topology = this.get(topologyId)
    if (!topology) return null
    // The `authored` slot is the PROJECT OVERLAY (DB-native, attachment_id NULL):
    // the operator's curation — exclusions, overrides, metrics bindings, settings —
    // folded as resolve()'s own contribution, first in the order. Absent → empty. A hand-drawn
    // Manual source is NOT here; it's an ordinary source in `snapshots` below.
    const overlay: SourceNetwork = this.readProjectOverlay(topology.id) ?? {
      network: { name: topology.name, nodes: [], links: [] },
    }
    const topologySources = this.topologySources.listByTopology(topology.id)
    // Scope POLICY → which sources' regions close the world (auto/open/closed).
    // resolve() is pure mechanism: it honors `scope:'closed'` marks; we stamp them
    // here per the topology's policy, on both the scope source(s) and the overlay
    // (operator-curated regions also scope, unless the topology is 'open').
    const scopeSourceIds = this.scopeSources(
      topology.id,
      topology.scopeMode,
      topology.scopeSourceId,
    )
    const scoped =
      topology.scopeMode !== 'open' && (overlay.network.groups?.length ?? 0) > 0
        ? applySourceMode(overlay, {
            nodeContribution: 'scoop',
            linkContribution: 'add',
            closeScope: true,
          })
        : overlay
    const project: SourceNetwork = scoped
    // Source priority feeds the resolver's field merge: when two sources
    // observe the same device, the higher-priority source wins each field it
    // holds. Mirrors `topology_data_sources.priority`. The project overlay
    // comes ahead of these in the order (handled inside resolve() as the `authored` input).
    const priorityBySource = new Map<string, number>()
    const modeBySource = new Map<string, SourceMode>()
    // Mode is a TOPOLOGY-WIDE merge method (not per-source): every topology source
    // gets the same node/link contribution derived from `topology.compositionMode`.
    //   additive   → scoop / add  (sources assert nodes + links)
    //   enrichment → anchor / update (sources only enrich; assert nothing new)
    const enrich = topology.compositionMode === 'enrichment'
    for (const tds of topologySources) {
      priorityBySource.set(tds.dataSourceId, tds.priority)
      if (tds.purpose === 'topology') {
        modeBySource.set(tds.dataSourceId, {
          nodeContribution: enrich ? 'anchor' : 'scoop',
          linkContribution: enrich ? 'update' : 'add',
          closeScope: scopeSourceIds.has(tds.dataSourceId),
        })
      }
    }
    const snapshots = this.readObservedSnapshots(topology.id, priorityBySource, modeBySource)
    // Topology-level scope criteria run in the Worker, post-merge. Hiding disconnected nodes
    // (`drawing.settings.hideDisconnected`, which rides on the merged model) is applied where a
    // picture of the model is made (`shownModel`), never to the model kept or per source.
    const projectEntities = readEntityElements(topology.id, PROJECT_SOURCE, this.db)
    return {
      project,
      ...(projectEntities && { projectEntities }),
      linkEntities: readLinkEntities(topology.id, this.db),
      snapshots,
      scope: topology.scope,
    }
  }

  /**
   * The snapshots feeding `resolve()` — one per attached source, read DB-native
   * from the contribution store (NOT the audit log). Each source's latest graph is
   * its `contribution_source` row (attachment_id NOT NULL); `buildGraph` projects
   * the decomposed rows back to a NetworkGraph. A hand-drawn Manual source is an
   * ordinary entry here; only the project overlay (NULL) is fed elsewhere.
   *
   * Properties this inherits from how contributions are written
   * (`ObservationsService.materializeContribution`):
   *   - failed scans are never ingested, so a contribution is always last-good
   *     (C7 — failed never retracts);
   *   - detaching a source cascades its contribution away, so only currently
   *     attached sources appear (the `priorityBySource` guard is a belt-and-braces
   *     filter on top of that).
   */
  /** The sources the 'auto' scope takes as the boundary: what a bake uses, for the UI to show. */
  autoScopeSourceIds(topologyId: string): string[] {
    return [...this.scopeSources(topologyId, 'auto', undefined)]
  }

  /**
   * The sources whose regions close the world under a scope policy. Which sources hold regions
   * is read from their stored contributions, so legacy observations are brought into the store
   * first (the bake's snapshot read would do it only afterwards).
   */
  private scopeSources(
    topologyId: string,
    scopeMode: ScopeMode,
    scopeSourceId: string | undefined,
  ): Set<string> {
    this.backfillObservedContributions(topologyId)
    const withRegions = new Set(
      (
        this.db
          .query(
            `SELECT DISTINCT source_id FROM contribution_element
              WHERE topology_id = ? AND kind = 'subgraph'`,
          )
          .all(topologyId) as { source_id: string }[]
      ).map((r) => r.source_id),
    )
    return computeScopeSources(
      scopeMode,
      scopeSourceId,
      this.topologySources.listByTopology(topologyId),
      (sourceId) => withRegions.has(sourceId),
    )
  }

  private readObservedSnapshots(
    topologyId: string,
    priorityBySource: Map<string, number>,
    modeBySource: Map<string, SourceMode>,
  ): SourceSnapshot[] {
    this.backfillObservedContributions(topologyId)
    // Every attached source's contribution (attachment_id NOT NULL) is a snapshot —
    // INCLUDING a hand-drawn Manual source, now an ordinary source folded by
    // priority. The project overlay (attachment_id NULL) is fed separately as
    // `authored`, and the `attachment_id IS NOT NULL` filter already excludes it,
    // so there is no double-count and no `type='manual'` branch here.
    const rows = this.db
      .query(
        `SELECT source_id, last_status, last_ok_at
         FROM contribution_source
         WHERE topology_id = ? AND attachment_id IS NOT NULL`,
      )
      .all(topologyId) as {
      source_id: string
      last_status: string | null
      last_ok_at: number | null
    }[]
    const typeOf = new Map(
      (
        this.db.query('SELECT id, type FROM data_sources').all() as { id: string; type: string }[]
      ).map((d) => [d.id, d.type]),
    )
    const snapshots: SourceSnapshot[] = []
    for (const r of rows) {
      if (!priorityBySource.has(r.source_id)) continue
      const built = buildNetwork(topologyId, r.source_id, this.db)
      if (!built) continue
      // Apply this source's composition mode (anchor nodes/links, closed scope)
      // before it enters resolve(). Additive (default) is a no-op.
      const mode = modeBySource.get(r.source_id)
      const source = mode ? applySourceMode(built, mode) : built

      // Read registry verdicts (entity_element) for this source so resolve()
      // can use entity ids as first-class cluster keys. Alias-resolved so a
      // merge tombstone is transparent to the resolver.
      const entities = readEntityElements(topologyId, r.source_id, this.db)

      // What the source says — a record, or what its devices say now — is its plugin's to declare.
      const claims = pluginRegistry.getInfo(typeOf.get(r.source_id) ?? '')?.claims
      snapshots.push({
        sourceId: r.source_id,
        capturedAt: r.last_ok_at ?? 0,
        status: (r.last_status as SourceSnapshot['status']) ?? 'ok',
        source,
        priority: priorityBySource.get(r.source_id) ?? 0,
        ...(claims && { claims }),
        ...(entities !== undefined ? { entities } : {}),
      })
    }
    return snapshots
  }

  /**
   * One-time lazy backfill of observed contributions from the legacy audit log.
   *
   * A source attached AND synced before the stage-3 cutover has its latest graph
   * in `topology_observations` but no `contribution_source` row yet. Without this,
   * its nodes would vanish from the diagram until the next sync — and a manual-mode
   * source might never auto-resync. So for each attached topology source that lacks
   * a contribution, materialize its latest non-failed audit snapshot. Idempotent:
   * once a contribution exists, the source is skipped, so this degrades to a cheap
   * existence check.
   *
   * GUARD on `lastSyncedAt != null` — the "data exists IFF attached AND synced"
   * invariant. A freshly (re-)attached source (incl. after a bulk source replace)
   * has `lastSyncedAt = null`, so its stale pre-detach audit rows are NOT revived:
   * a fresh attachment shows nothing until you Sync. Only a genuinely-synced source
   * (pre-cutover) is backfilled.
   *
   * Scoped to the CURRENT attachment's lifecycle: only audit captured at/after the
   * attach row's `createdAt` is eligible. This closes the one residual resurrection
   * path — a fresh re-attach whose first sync FAILS (which still stamps
   * `lastSyncedAt` but writes no contribution): the stale pre-detach audit predates
   * the new attach row, so it's excluded.
   */
  private backfillObservedContributions(topologyId: string): void {
    const have = new Set(
      (
        this.db
          .query(
            'SELECT source_id FROM contribution_source WHERE topology_id = ? AND attachment_id IS NOT NULL',
          )
          .all(topologyId) as { source_id: string }[]
      ).map((r) => r.source_id),
    )
    for (const tds of this.topologySources.listByPurpose(topologyId, 'topology')) {
      // A never-synced source (incl. a fresh hand-drawn Manual, syncMode 'manual')
      // has lastSyncedAt == null → nothing to backfill. No type='manual' branch.
      if (tds.lastSyncedAt == null) continue
      if (have.has(tds.dataSourceId)) continue
      const row = this.db
        .query(
          `SELECT graph_json, status, captured_at
           FROM topology_observations
           WHERE topology_id = ? AND source_id = ? AND status != 'failed'
             AND graph_json IS NOT NULL AND captured_at >= ?
           ORDER BY captured_at DESC, rowid DESC
           LIMIT 1`,
        )
        .get(topologyId, tds.dataSourceId, tds.createdAt) as
        | { graph_json: string; status: string; captured_at: number }
        | undefined
      if (!row) continue
      const source = JSON.parse(row.graph_json) as SourceNetwork
      ingestNetwork(
        topologyId,
        tds.dataSourceId,
        source,
        { attachmentId: tds.id, lastStatus: row.status, lastOkAt: row.captured_at },
        this.db,
      )
    }
  }

  /**
   * Derive the element-keyed metrics mapping (axis 2) for a resolved graph from
   * the `metrics_mapping` rows (Phase 2). Each row is keyed by a stable entity
   * id; we project it back to the element id it belongs to via the graph's
   * stamped `entityId`s, following aliases so a row stored against a pre-merge id
   * still resolves to its survivor. Only rows of a currently-attached metrics
   * source count (a row left by a detached source must not keep driving the
   * mapping). Used by both a fresh resolve and an artifact hydrate so the two
   * agree; the graph MUST be the entityId-stamped resolved graph.
   */
  private buildMapping(
    topologyId: string,
    graph: NetworkGraph,
    record: ResolvedRecord,
  ): MetricsMapping | undefined {
    const mappingsBySource = this.buildMappingsBySource(topologyId, graph, record)
    const orderedSources = this.topologySources.listByPurpose(topologyId, 'metrics')
    const nodes: Record<string, NodeMetricsMapping> = {}
    const links: Record<string, LinkMetricsMapping> = {}

    // Compatibility projection for existing clients: expose the union of all
    // source-qualified rows, with the highest-priority source winning only when
    // two sources map the SAME element. Polling never uses this lossy view.
    for (const source of orderedSources) {
      const mapping = mappingsBySource.get(source.dataSourceId)
      if (!mapping) continue
      for (const [nodeId, nodeMapping] of Object.entries(mapping.nodes)) {
        if (!nodes[nodeId]) nodes[nodeId] = nodeMapping
      }
      for (const [linkId, linkMapping] of Object.entries(mapping.links)) {
        if (!links[linkId]) links[linkId] = linkMapping
      }
    }

    return Object.keys(nodes).length > 0 || Object.keys(links).length > 0
      ? { nodes, links }
      : undefined
  }

  /**
   * Project source-provided defaults plus entity-keyed human overrides into one
   * element-keyed mapping PER metrics source. Empty override rows suppress defaults.
   *
   * A node can legitimately be observed by several systems (for example CV-CUE
   * for AP health and Prometheus/SNMP for interface traffic). Keeping these rows
   * separate is what lets each plugin receive the host-id namespace it owns.
   */
  buildMappingsBySource(
    topologyId: string,
    graph: NetworkGraph,
    record: ResolvedRecord,
  ): Map<string, MetricsMapping> {
    const orderedSources = this.topologySources.listByPurpose(topologyId, 'metrics')
    const activeSourceIds = new Set(orderedSources.map((s) => s.dataSourceId))
    const mappings = new Map<string, MetricsMapping>()
    for (const sourceId of activeSourceIds) {
      // Source-provided defaults are refreshed by sync; entity-keyed human rows win.
      mappings.set(sourceId, deriveMapping(graph, record.observation, new Set([sourceId])))
    }

    const rows = (
      this.db
        .query(
          'SELECT entity_id, kind, source_id, payload_json FROM metrics_mapping WHERE topology_id = ?',
        )
        .all(topologyId) as {
        entity_id: string
        kind: string
        source_id: string
        payload_json: string
      }[]
    ).map(castMappingRow)
    if (rows.length === 0) return mappings

    const { nodeEntityIds, linkKeyByEntity, linkByEntity } = this.indexGraphEntities(graph, record)
    const nodeById = new Map(graph.nodes.map((n) => [n.id, n]))
    for (const row of rows) {
      if (!activeSourceIds.has(row.source_id)) continue
      const mapping = mappings.get(row.source_id)
      if (!mapping) continue
      const eid = resolveEntityAlias(row.entity_id, this.db)
      if (row.kind === 'node') {
        if (!nodeEntityIds.has(eid)) continue
        const stored = JSON.parse(row.payload_json) as NodeMetricsMapping
        if (!stored.hostId && !stored.hostName) delete mapping.nodes[eid]
        else mapping.nodes[eid] = stored
        continue
      }

      const linkKey = linkKeyByEntity.get(eid)
      const link = linkByEntity.get(eid)
      if (!linkKey || !link) continue
      const stored = JSON.parse(row.payload_json) as StoredLinkMapping
      if (
        !stored.monitoredNodeEntityId &&
        !stored.monitoredNodeId &&
        !stored.interface &&
        stored.bandwidth === undefined
      ) {
        delete mapping.links[linkKey]
        continue
      }
      let monitoredNodeId: string | undefined
      if (stored.monitoredNodeEntityId || stored.monitoredNodeId) {
        monitoredNodeId = this.resolveMonitoredNodeId(stored, link, nodeEntityIds, nodeById)
        if (!monitoredNodeId) continue
      }
      mapping.links[linkKey] = {
        ...(monitoredNodeId ? { monitoredNodeId } : {}),
        ...(stored.interface !== undefined ? { interface: stored.interface } : {}),
        ...(stored.bandwidth !== undefined ? { bandwidth: stored.bandwidth } : {}),
      }
    }
    return mappings
  }

  /**
   * Index the record's entity ids for the mapping read path and orphan/reassign operations.
   * Returns:
   *   - `nodeEntityIds` — entity ids of all stamped nodes. Since Phase 3 the
   *     resolved element id IS the entity id for stamped nodes (post-flip
   *     invariant: `node.id === record.entities.nodes[node.id]`), so a presence
   *     check here doubles as the element-key lookup — no `entityId → node` map needed.
   *   - `linkKeyByEntity` — entity id → link mapping key (`link.id || link-${i}`).
   *     The `link-${i}` fallback key differs from the entity id for unstamped
   *     links, so this map CANNOT be replaced by direct id emission; it must stay.
   *   - `linkByEntity` — entity id → Link struct, needed to supply link endpoints
   *     to resolveMonitoredNodeId and orphan detection.
   *   - `presentEntityIds` — all stamped entity ids (nodes ∪ links), used for
   *     presence filtering in buildMapping, mappingOrphans, and reassignOrphan.
   */
  private indexGraphEntities(
    graph: NetworkGraph,
    record: ResolvedRecord,
  ): {
    nodeEntityIds: Set<EntityId>
    linkKeyByEntity: Map<EntityId, string>
    linkByEntity: Map<EntityId, Link>
    presentEntityIds: Set<EntityId>
  } {
    const nodeEntityIds = new Set<EntityId>()
    const linkKeyByEntity = new Map<EntityId, string>()
    const linkByEntity = new Map<EntityId, Link>()
    const presentEntityIds = new Set<EntityId>()
    for (const node of graph.nodes) {
      const entityId = record.entities.nodes[node.id]
      if (entityId) {
        nodeEntityIds.add(entityId)
        presentEntityIds.add(entityId)
      }
    }
    for (const [i, link] of graph.links.entries()) {
      const key = link.id || `link-${i}`
      const entityId = record.entities.links[key]
      if (entityId) {
        linkKeyByEntity.set(entityId, key)
        linkByEntity.set(entityId, link)
        presentEntityIds.add(entityId)
      }
    }
    return { nodeEntityIds, linkKeyByEntity, linkByEntity, presentEntityIds }
  }

  /**
   * Resolve a stored link mapping to the monitored node's CURRENT resolved
   * element id. Prefers the persisted entity id (alias-followed → current id).
   * Since Phase 3 the element id IS the entity id for stamped nodes, so when
   * `stored.monitoredNodeEntityId` resolves to a present entity, that entity id
   * is returned directly — no node-object dereference needed.
   *
   * Legacy rows (written before the Phase 3 id flip) stored a now-stale element
   * id instead: the monitored node is one of the link's two endpoints, so the
   * monitored interface name picks which end, and a still-current id (unstamped
   * element that never flipped) matches an endpoint directly. Returns undefined
   * when nothing anchors, so the caller surfaces an orphan rather than emitting a
   * dangling reference the poller would silently drop.
   */
  private resolveMonitoredNodeId(
    stored: StoredLinkMapping,
    link: Link,
    nodeEntityIds: ReadonlySet<EntityId>,
    nodeById: ReadonlyMap<string, Node>,
  ): string | undefined {
    if (stored.monitoredNodeEntityId) {
      // Post-Phase-3 short-circuit: node.id === entityId for stamped nodes.
      // Presence in nodeEntityIds confirms the element exists; return its id directly.
      const resolvedEid = resolveEntityAlias(stored.monitoredNodeEntityId, this.db)
      if (nodeEntityIds.has(resolvedEid)) return resolvedEid
    }
    // Legacy row (pre-Phase-3): the monitored node is one of the link's two
    // endpoints. The stored interface name identifies which end (matched against
    // the endpoint port's id / ifName / label), and a still-current node id
    // (an unstamped element that never flipped) matches an endpoint directly.
    const iface = stored.interface
    if (iface) {
      const fromMatches = endpointMatchesInterface(nodeById, link.from, iface)
      const toMatches = endpointMatchesInterface(nodeById, link.to, iface)
      // Fix 4 (#547): if the interface name matches BOTH endpoints (LAG /
      // parallel links / same-named ports on each side), we cannot tell which
      // end the operator meant. Return undefined so the row surfaces as an
      // orphan the operator can repair, rather than silently guessing wrong
      // half the time.
      if (fromMatches && toMatches) return undefined
      if (fromMatches) return link.from.node
      if (toMatches) return link.to.node
    }
    if (stored.monitoredNodeId === link.from.node) return link.from.node
    if (stored.monitoredNodeId === link.to.node) return link.to.node
    return undefined
  }

  /**
   * Metrics-mapping rows that cannot be projected onto the current resolved
   * graph — the drift surface (Terraform-style) the operator must repair.
   * Two categories:
   *
   *   1. The entity is NOT present in the current graph (the element was removed
   *      or retired). Element ids are unknown (the element is gone), so entries
   *      are reported by entity id + kind + payload.
   *
   *   2. Fix 4 (#547): a link row whose stored interface name matches BOTH
   *      endpoints (LAG / parallel links / same-named ports) — resolveMonitoredNodeId
   *      returns undefined to avoid a silent wrong-endpoint guess, so the row
   *      can't project and must surface here so the operator can reassign or
   *      discard it.
   *
   * Alias-following keeps a merged entity from showing as an orphan. Scoped to
   * the active metrics source(s); a row left by a detached source is inactive,
   * not an orphan.
   */
  async mappingOrphans(
    id: string,
  ): Promise<{ entityId: string; kind: string; sourceId: string; payload: unknown }[]> {
    const parsed = await this.getParsed(id)
    if (!parsed) return []
    const activeSourceIds = new Set(
      this.topologySources.listByPurpose(id, 'metrics').map((s) => s.dataSourceId),
    )
    // Trust boundary: DB read — cast entity_id to EntityId via castMappingRow.
    const rows = (
      this.db
        .query(
          'SELECT entity_id, kind, source_id, payload_json FROM metrics_mapping WHERE topology_id = ?',
        )
        .all(id) as { entity_id: string; kind: string; source_id: string; payload_json: string }[]
    ).map(castMappingRow)
    const { nodeEntityIds, presentEntityIds, linkByEntity } = this.indexGraphEntities(
      parsed.graph,
      parsed.record,
    )
    const nodeById = new Map(parsed.graph.nodes.map((n) => [n.id, n]))
    const orphans: { entityId: string; kind: string; sourceId: string; payload: unknown }[] = []
    for (const row of rows) {
      if (!activeSourceIds.has(row.source_id)) continue
      const eid = resolveEntityAlias(row.entity_id, this.db)
      if (!presentEntityIds.has(eid)) {
        // Category 1: entity not in current graph.
        orphans.push({
          entityId: row.entity_id,
          kind: row.kind,
          sourceId: row.source_id,
          payload: JSON.parse(row.payload_json),
        })
        continue
      }
      // Category 2: link row whose monitored node can't be resolved (ambiguous
      // interface or missing anchor). Only check link rows — node rows don't need
      // an endpoint resolution step.
      if (row.kind === 'link') {
        const link = linkByEntity.get(eid)
        if (link) {
          const stored = JSON.parse(row.payload_json) as StoredLinkMapping
          const monitoredNodeId = this.resolveMonitoredNodeId(stored, link, nodeEntityIds, nodeById)
          if (!monitoredNodeId) {
            orphans.push({
              entityId: row.entity_id,
              kind: row.kind,
              sourceId: row.source_id,
              payload: JSON.parse(row.payload_json),
            })
          }
        }
      }
    }
    return orphans
  }

  /**
   * Server-side link auto-map: for each unmapped link whose endpoint nodes are
   * mapped to hosts, resolves the monitored endpoint + interface by matching the
   * endpoint port's identity keys (id / ifName / label) against the metrics
   * source's reported interfaces. Writes via updateMapping so results are
   * entity-keyed and durable. Returns a summary { matched, total, skipped }.
   *
   * The `overwrite` option controls whether links that already have both a
   * monitored node and an interface set are re-matched (true) or skipped (false).
   *
   * `opts.sourceId` — fetch interfaces from this specific metrics source and
   * persist results under it (Wave B-3, #569). Must be an ATTACHED
   * `metrics`-purpose source; signals `error: 'invalidSource'` when not.
   * When omitted every attached source is planned and persisted independently.
   */
  async autoMapLinks(
    id: string,
    dataSourceService: DataSourceService,
    opts: { overwrite?: boolean; sourceId?: string } = {},
  ): Promise<{
    matched: number
    total: number
    skipped: number
    /** Links an interface was found for but whose mapping could not be kept. */
    unstored: number
    error?: 'invalidSource'
  }> {
    const parsed = await this.getParsed(id)
    if (!parsed) throw new Error('topology not resolved; cannot auto-map links')
    const total = parsed.graph.links.length

    // Resolve which metrics sources to plan. Each source uses only its own node
    // bindings and interface inventory; mixing them would let a CV-CUE chassis
    // id leak into an SNMP query (or vice versa).
    const attached = this.topologySources.listByPurpose(id, 'metrics')
    let sourceIds: string[]
    if (opts.sourceId) {
      const found = attached.find((s) => s.dataSourceId === opts.sourceId)
      if (!found) return { matched: 0, total, skipped: 0, unstored: 0, error: 'invalidSource' }
      sourceIds = [opts.sourceId]
    } else {
      sourceIds = attached.map((s) => s.dataSourceId)
    }

    if (sourceIds.length === 0) return { matched: 0, total, skipped: 0, unstored: 0 }

    const mappingsBySource = this.buildMappingsBySource(id, parsed.graph, parsed.record)
    const nodeById = new Map(parsed.graph.nodes.map((n) => [n.id, n]))
    const overwrite = opts.overwrite ?? false
    const plannableLinks = parsed.graph.links.map((link, i) => ({
      key: link.id || `link-${i}`,
      from: { node: link.from.node, port: link.from.port ?? '' },
      to: { node: link.to.node, port: link.to.port ?? '' },
    }))

    // Port name candidates for an endpoint: id (the port's name IS its interface name), the
    // full interfaceName, label, and aliases — in preference order.
    const portCandidates = (nodeId: string, portId: string): string[] => {
      const port = nodeById.get(nodeId)?.ports?.find((p) => p.id === portId)
      if (!port) return portId ? [portId] : []
      const label = Array.isArray(port.label) ? port.label[0] : port.label
      return [port.id, port.interfaceName, label, ...(port.aliases ?? [])].filter(
        (s): s is string => typeof s === 'string' && s.length > 0,
      )
    }

    const matchedKeys = new Set<string>()
    const skippedKeys = new Set<string>()
    let unstored = 0
    for (const sourceId of sourceIds) {
      const currentMapping = mappingsBySource.get(sourceId) ?? { nodes: {}, links: {} }
      const hostByNode = new Map<string, string>()
      for (const [nodeId, nodeMapping] of Object.entries(currentMapping.nodes)) {
        if (nodeMapping.hostId) hostByNode.set(nodeId, nodeMapping.hostId)
      }

      const neededHosts = new Set<string>()
      for (const link of plannableLinks) {
        const prior = currentMapping.links[link.key]
        if (!overwrite && prior?.monitoredNodeId && prior.interface) {
          skippedKeys.add(link.key)
          continue
        }
        const fromHost = hostByNode.get(link.from.node)
        const toHost = hostByNode.get(link.to.node)
        if (fromHost) neededHosts.add(fromHost)
        if (toHost) neededHosts.add(toHost)
      }

      const ifacesByHost = await unionInterfacesAcrossSources(
        [...neededHosts],
        [sourceId],
        (sid, hostId) => dataSourceService.getHostItems(sid, hostId),
        mapWithConcurrency,
      )
      const plan = planLinkAutoMap(
        plannableLinks,
        currentMapping.links,
        {
          hostForNode: (nodeId) => hostByNode.get(nodeId),
          portCandidates,
          interfacesForHost: (hostId) => ifacesByHost.get(hostId) ?? [],
        },
        { overwrite },
      )
      for (const linkKey of Object.keys(plan.resolved)) matchedKeys.add(linkKey)
      if (plan.matched === 0) continue

      const written = await this.updateMapping(
        id,
        {
          nodes: { ...currentMapping.nodes },
          links: { ...currentMapping.links, ...plan.resolved },
        },
        { sourceId },
      )
      // a match that could not be kept is not a mapping: report it apart, not as matched
      unstored += written.skipped.links
    }

    return {
      matched: Math.max(0, matchedKeys.size - unstored),
      total,
      skipped: skippedKeys.size,
      unstored,
    }
  }

  /**
   * Reassign an orphaned metrics_mapping row to a live entity (Phase 4).
   * Validates that the target entity exists in the current resolved graph and
   * that the orphan and target kinds match. Returns `ok: false` with a reason
   * when either check fails, so the caller surfaces WHY a repair was refused.
   *
   * Semantics note: "orphaned" means absent from the CURRENT graph, which can
   * be transient (an observation gap). If the original entity is later
   * re-observed, it comes back UNMAPPED — the moved rows stay with the target
   * (the operator's explicit choice is never silently reverted). Reassignment
   * is therefore only the *final* answer for permanently removed elements; a
   * returning device needs a fresh mapping (auto-map re-covers it).
   *
   * Fix 1 (#547): with the new PK (topology_id, entity_id, source_id) an orphaned
   * entity can have multiple rows (one per source). Reassign moves ALL of that
   * entity's rows to the target entity id — all sources' bindings travel together.
   * This preserves every source's payload without information loss.
   */
  async reassignOrphan(
    topologyId: string,
    entityId: string,
    toEntityId: string,
  ): Promise<{ ok: boolean; error?: string }> {
    const parsed = await this.getParsed(topologyId)
    if (!parsed) return { ok: false, error: 'topology not resolved' }

    // Trust boundary: entityId and toEntityId arrive from HTTP params — validated by the DB
    // lookup that follows (if the id isn't in metrics_mapping the lookup returns null).
    const brandedEntityId = asEntityId(entityId)
    const brandedToEntityId = asEntityId(toEntityId)

    // Verify at least one orphan row exists for this entity (nothing to move otherwise).
    // Use the first row to determine kind for validation.
    const orphanRow = this.db
      .query<
        { entity_id: string; kind: string; source_id: string; payload_json: string },
        [string, string]
      >(
        'SELECT entity_id, kind, source_id, payload_json FROM metrics_mapping WHERE topology_id = ? AND entity_id = ? LIMIT 1',
      )
      .get(topologyId, brandedEntityId)
    if (!orphanRow) return { ok: false, error: 'orphan not found' }
    const typedOrphanRow = castMappingRow(orphanRow)

    const { nodeEntityIds, presentEntityIds, linkKeyByEntity } = this.indexGraphEntities(
      parsed.graph,
      parsed.record,
    )
    // Follow aliases so a caller passing a pre-merge id still lands on the survivor.
    const resolvedTarget = resolveEntityAlias(brandedToEntityId, this.db)
    if (!presentEntityIds.has(resolvedTarget)) {
      return { ok: false, error: 'target entity not in current graph' }
    }

    // Kind must match (node→node, link→link) — a link binding on a node makes
    // no sense to the poller.
    if (typedOrphanRow.kind === 'node' && !nodeEntityIds.has(resolvedTarget)) {
      return { ok: false, error: 'kind mismatch: target is not a node' }
    }
    if (typedOrphanRow.kind === 'link' && !linkKeyByEntity.has(resolvedTarget)) {
      return { ok: false, error: 'kind mismatch: target is not a link' }
    }

    // Move ALL rows for this entity (one per source) to the target entity id.
    this.db
      .query('UPDATE metrics_mapping SET entity_id = ? WHERE topology_id = ? AND entity_id = ?')
      .run(resolvedTarget, topologyId, brandedEntityId)
    // The mapping is re-derived from these rows on every read → only drop the
    // RAM cache; no resolve/layout re-run needed.
    this.invalidateMappingCache(topologyId)
    return { ok: true }
  }

  /**
   * Discard an orphaned metrics_mapping row (Phase 4). Returns true when a row
   * was deleted, false when the entity had no row.
   *
   * Fix 1 (#547): with the new PK (topology_id, entity_id, source_id) an orphaned
   * entity can have multiple rows (one per source). Discard deletes ALL of that
   * entity's rows — all sources' bindings are removed together, which is the
   * correct "forget this broken mapping" semantics.
   */
  discardOrphan(topologyId: string, entityId: string): boolean {
    // Trust boundary: entityId arrives from HTTP params — validated by the DB lookup.
    const brandedEntityId = asEntityId(entityId)
    const result = this.db
      .query('DELETE FROM metrics_mapping WHERE topology_id = ? AND entity_id = ?')
      .run(topologyId, brandedEntityId)
    if (result.changes > 0) this.invalidateMappingCache(topologyId)
    return result.changes > 0
  }

  /**
   * Full registry reset (Phase 4): wipe entity_registry, entity_identity_key,
   * entity_alias, entity_retire_counter, and metrics_mapping for this topology.
   * The next resolve re-mints fresh entities. DISTINCT from Rebuild (which keeps
   * the human/entity layer); this discards every stable id and mapping — the
   * "complete re-initialization" the design mentions. Guard with a confirm in
   * the UI (it drops durable mappings).
   */
  resetRegistry(topologyId: string): void {
    // entity_identity_key, entity_alias, and entity_retire_counter all cascade
    // on entity_registry delete (via their entity_id FKs). metrics_mapping does
    // NOT cascade (no FK to entity_registry), so delete it explicitly first.
    this.db.query('DELETE FROM metrics_mapping WHERE topology_id = ?').run(topologyId)
    this.db.query('DELETE FROM entity_registry WHERE topology_id = ?').run(topologyId)
    this.clearCacheEntry(topologyId)
  }

  /** Current composition revision for a topology (0 if column/row missing). */
  /**
   * Current composition revision (bumped on every invalidation). Public:
   * the share SSE stream sends it so viewers can refetch the graph on
   * real changes instead of polling on a timer.
   */
  compositionRevisionOf(id: string): number {
    try {
      const row = this.db
        .query('SELECT composition_revision AS r FROM topologies WHERE id = ?')
        .get(id) as { r: number } | undefined
      return row?.r ?? 0
    } catch {
      return 0
    }
  }

  /**
   * Hydrate a ParsedTopology from the persisted resolved-graph artifact, if one
   * exists and is current (matching composition revision + resolver version).
   * With `allowStale`, the revision check is skipped — the serving layer uses
   * this to keep showing the last-good diagram while a bake is in flight (the
   * resolver-version check still applies; a wrong-shape artifact never serves).
   * Returns null on any miss/staleness/parse error so the caller recomputes.
   * Metrics are always rebuilt empty (live values come per-poll); mapping is
   * re-derived from the stored graph so it tracks binding/residual edits.
   */
  private tryHydrateArtifact(
    topology: Topology,
    opts?: { allowStale?: boolean },
  ): ParsedTopology | null {
    try {
      const row = this.db
        .query('SELECT * FROM topology_resolved_graph WHERE topology_id = ?')
        .get(topology.id) as ResolvedGraphRow | undefined
      if (!row) return null
      if (row.resolver_version !== RESOLVER_VERSION) return null
      if (!opts?.allowStale && row.built_revision !== this.compositionRevisionOf(topology.id))
        return null
      return this.parsedOf(
        topology,
        JSON.parse(row.model_json) as NetworkModel,
        JSON.parse(row.record_json) as ResolvedRecord,
        JSON.parse(row.scene_json) as DrawingScene,
      )
    } catch {
      return null
    }
  }

  /**
   * A baked model and record as served: the graph drawn from the model, and what is read from the
   * database beside them (the metrics source, the mapping). A fresh bake and an artifact read go
   * through here alike, so the two agree.
   */
  private parsedOf(
    topology: Topology,
    model: NetworkModel,
    record: ResolvedRecord,
    scene: DrawingScene,
  ): ParsedTopology {
    const graph = toNetworkGraph(shownModel(model))
    const metricsSourceId = this.metricsSourceIdFor(topology.id)
    const mapping = this.buildMapping(topology.id, graph, record)
    return {
      id: topology.id,
      name: topology.name,
      model,
      record,
      graph,
      scene,
      metrics: this.createEmptyMetrics(graph),
      ...(metricsSourceId !== undefined ? { metricsSourceId } : {}),
      // buildMapping projects entity-keyed rows back through the record's ids — which ARE the
      // entity ids — so the mapping keys line up with the element ids the client sees and sends.
      ...(mapping !== undefined ? { mapping } : {}),
    }
  }

  /**
   * Persist the baked model, its record and its scene as a derived artifact,
   * stamped with the revision it was built FROM (captured before the resolve, so
   * a mid-resolve input change leaves this immediately stale). Best-effort.
   */
  private writeResolvedArtifact(
    topology: Topology,
    parsed: ParsedTopology,
    builtRevision: number,
  ): void {
    try {
      this.db
        .query(
          `INSERT OR REPLACE INTO topology_resolved_graph
             (topology_id, model_json, record_json, scene_json,
              built_revision, resolver_version, computed_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          topology.id,
          JSON.stringify(parsed.model),
          JSON.stringify(parsed.record),
          JSON.stringify(parsed.scene),
          builtRevision,
          RESOLVER_VERSION,
          timestamp(),
        )
    } catch {
      // Persisting is best-effort — a failure just means the next read recomputes.
    }
  }

  // parseContent() was removed when content_json stopped flowing
  // through the topology row — observation payloads are now validated
  // at the API boundary (api/observations.ts) and at resolve() time.

  /**
   * Read the PROJECT OVERLAY — the project's own own contribution, first in the order
   * (`attachment_id` NULL, `source_id` = {@link PROJECT_SOURCE}). Holds the
   * operator's curation: exclusions, field overrides, metrics bindings, and
   * graph-level display settings. Fed to `resolve()` as `authored`. Returns null
   * when the project has no overlay yet.
   *
   * Public so the discovery-policy / mapping APIs can read it to mutate.
   *
   * No legacy fallback: a hand-drawn Manual *source* records its own
   * observations like any source, so reading its observations here would
   * wrongly conflate source content with the overlay.
   */
  readProjectOverlay(topologyId: string): SourceNetwork | null {
    return buildNetwork(topologyId, PROJECT_SOURCE, this.db)
  }

  /**
   * Persist the PROJECT OVERLAY (attachment_id NULL, {@link PROJECT_SOURCE}). This
   * is where ALL operator curation lands — exclusions, overrides, metrics bindings,
   * display settings. It is owned by the project, NOT a data source: writing it
   * never creates or attaches a Manual source (no phantom spawn, no orphan).
   * `idx_contrib_one_intrinsic` keeps it to one per topology. resolve() folds it as
   * the project's own `authored` contribution. Per-topology: an edit to X invalidates X.
   */
  async writeProjectOverlay(topologyId: string, overlay: SourceNetwork): Promise<void> {
    ingestNetwork(
      topologyId,
      PROJECT_SOURCE,
      overlay,
      { attachmentId: null, lastStatus: 'ok', lastOkAt: timestamp() },
      this.db,
    )
    adoptOrMintForGraph(topologyId, PROJECT_SOURCE, this.db)
    this.clearCacheEntry(topologyId)
  }

  /**
   * Create empty metrics structure for a graph
   */
  private createEmptyMetrics(graph: NetworkGraph): MetricsData {
    const nodes: Record<string, { status: 'up' | 'down' | 'unknown' }> = {}
    const links: Record<string, { status: 'up' | 'down' | 'unknown'; utilization?: number }> = {}

    for (const node of graph.nodes) {
      nodes[node.id] = { status: 'unknown' }
    }

    for (const [i, link] of graph.links.entries()) {
      const linkId = link.id || `link-${i}`
      links[linkId] = { status: 'unknown' }
    }

    return {
      nodes,
      links,
      timestamp: Date.now(),
    }
  }

  /**
   * Get parse error for a topology (if any)
   */
  getParseError(id: string): TopologyParseError | undefined {
    return this.errorCache.get(id)
  }

  /**
   * Get all topology parse errors
   */
  getAllParseErrors(): TopologyParseError[] {
    return Array.from(this.errorCache.values())
  }

  /**
   * Update metrics for a cached topology
   */
  updateMetrics(id: string, metrics: MetricsData): void {
    const cached = this.cache.get(id)
    if (cached) {
      cached.metrics = metrics
    }
  }

  /**
   * Get cached render output
   */
  getRenderCache(id: string): object | undefined {
    return this.renderCache.get(id)
  }

  /**
   * Set cached render output
   */
  setRenderCache(id: string, output: object): void {
    this.renderCache.set(id, output)
  }

  /**
   * Clear all cached topologies. Also bumps every composition revision so the
   * persisted resolved-graph artifacts (L2) are invalidated in lockstep — a
   * bulk RAM clear must not leave stale artifacts servable.
   */
  clearCache(): void {
    this.cache.clear()
    this.renderCache.clear()
    this.errorCache.clear()
    try {
      this.db.query('UPDATE topologies SET composition_revision = composition_revision + 1').run()
    } catch {
      // Pre-migration / no rows — RAM clear still applied.
    }
  }

  /**
   * Invalidate every topology attached to a given data source. Used when the
   * data source itself changes (config edit — priority / connection — or
   * deletion) so attached topologies don't serve a stale resolved artifact.
   */
  clearCacheForDataSource(dataSourceId: string): void {
    const rows = this.db
      .query('SELECT DISTINCT topology_id FROM topology_data_sources WHERE data_source_id = ?')
      .all(dataSourceId) as { topology_id: string }[]
    for (const { topology_id } of rows) this.clearCacheEntry(topology_id)
  }

  /**
   * Clear cached topology by ID. Also bumps `composition_revision` so the
   * persisted resolved-graph artifact (L2) is invalidated in lockstep with the
   * RAM cache — every invalidation site funnels through here, so the artifact
   * can never be served stale relative to a RAM clear.
   */
  clearCacheEntry(id: string): void {
    this.cache.delete(id)
    this.renderCache.delete(id)
    this.errorCache.delete(id)
    this.bumpCompositionRevision(id)
  }

  /**
   * Force a full re-derive with the CURRENT resolver/layout: drop the cached
   * artifact (`clearCacheEntry` bumps the composition revision so the next read
   * cannot reuse it) and kick one fresh bake. The single primitive behind
   * "Sync all" completion and the Rebuild action, and the supported way to pick
   * up a layout-code change without bumping RESOLVER_VERSION. Returns the bake
   * promise so progress-tracking callers (the sync job) can await it; request
   * handlers fire-and-forget and let stale-while-revalidate serve the old figure
   * until the bake lands.
   */
  rebake(id: string): Promise<void> {
    this.clearCacheEntry(id)
    return kickDerivation(id, this)
  }

  /** Bump the composition revision (invalidates the persisted resolved artifact). */
  private bumpCompositionRevision(id: string): void {
    try {
      this.db
        .query('UPDATE topologies SET composition_revision = composition_revision + 1 WHERE id = ?')
        .run(id)
    } catch {
      // Column missing (pre-migration) or row gone — invalidation degrades to
      // the RAM cache only, which is still correct within the process.
    }
  }

  /**
   * List all topology names (for compatibility with old API)
   */
  listNames(): string[] {
    return this.list().map((t) => t.name)
  }

  /**
   * Initialize with sample topology if database is empty
   * Draws the core sample network and stores it as the project overlay
   * Only runs when DEMO_MODE environment variable is set to 'true'
   */
  async initializeSample(): Promise<void> {
    // Skip sample creation unless DEMO_MODE is enabled
    if (process.env['DEMO_MODE'] !== 'true') {
      return
    }

    const existing = this.list()
    if (existing.length > 0) {
      return
    }

    console.log('[TopologyService] Demo mode: creating sample network')

    const sample = sampleNetworkModel()
    const graph = sample.config

    // The sample is the project's own content → the project overlay
    // (no Manual data source is spawned).
    const created = await this.create({ name: 'Sample Network' })
    await this.writeProjectOverlay(created.id, {
      network: sample.config,
      ...(sample.drawing && { drawing: sample.drawing }),
    })

    console.log(
      '[TopologyService] Sample network created:',
      created.id,
      graph.nodes.length,
      'nodes,',
      graph.links.length,
      'links',
    )
  }
}
