/**
 * Topology Observations Service
 *
 * Manages the `topology_observations` table — one append-only row per
 * source-snapshot. This is the **audit / history log** (status, captured-at,
 * counts, raw graph for the history-detail view): it powers the "Recent
 * observations" surfaces and the retraction-hysteresis counter.
 *
 * It is NO LONGER what the resolver reads. The canonical observed state — the
 * latest graph each external source contributes — now lives DB-native in the
 * `contribution_*` store (one `contribution_source` row per attached source,
 * decomposed into queryable element/link/attachment rows). `record()` is the
 * single choke point every observed writer funnels through, so it materializes
 * that contribution here too: in one transaction it ingests what was observed into the
 * contribution store (canonical) and appends the audit row (history) — a
 * current-state table + event log that can't diverge; see db-native-persistence.md.
 *
 * Design references:
 *   - apps/server/docs/design/db-native-persistence.md
 *   - apps/server/docs/design/topology-foundation.md
 */

import { createHash } from 'node:crypto'
import type { Origin } from '@shumoku/plugin-sdk'
import { generateId, getDatabase, timestamp } from '../db/index.js'
import type { Database } from '../db/sqlite.js'
import type { SourceNetwork } from '../observation/types.js'
import { buildNetwork, ingestNetwork } from './contribution-store.js'
import { adoptOrMintForGraph, retireStaleEntities } from './entity-registry.js'
import { normalizeObservationSource } from './observation-graph.js'

/**
 * Hash of a contribution's STRUCTURAL content: volatile per-scan fields
 * (`observedAt` timestamps stamped on every node/provenance by plugins) are
 * stripped so two scans of an unchanged network hash identically. Key order
 * is whatever the plugin produced — deterministic for identical upstream
 * data, which is exactly the case the gate exists for.
 */
export function contributionContentHash(source: SourceNetwork): string {
  const strip = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(strip)
    if (v && typeof v === 'object') {
      const out: Record<string, unknown> = {}
      for (const [k, val] of Object.entries(v)) {
        if (k === 'observedAt') continue
        out[k] = strip(val)
      }
      return out
    }
    return v
  }
  return createHash('sha256')
    .update(JSON.stringify(strip(source)))
    .digest('hex')
}

export type ObservationStatus = 'ok' | 'partial' | 'failed' | 'empty'

export interface TopologyObservation {
  id: string
  topologyId: string
  sourceId: string
  capturedAt: number
  status: ObservationStatus
  statusMessage?: string
  /** What the source sent, as sent, for audit/history; never assume it is safe to render. */
  source: unknown
  nodeCount: number
  linkCount: number
  portCount: number
  createdAt: number
  /**
   * Whether this snapshot CHANGED the source's canonical contribution
   * (structural hash differs from the stored one). False for failed scans,
   * out-of-order arrivals, unattached sources — and, crucially, for re-scans
   * of an unchanged network. Callers use this as the no-change gate: skip the
   * composition-revision bump (and the multi-minute layout re-bake) when
   * nothing the diagram shows has changed.
   */
  contributionChanged?: boolean
}

export interface RecordObservationInput {
  topologyId: string
  sourceId: string
  capturedAt: number
  status: ObservationStatus
  statusMessage?: string
  /** What the source observed, as it sent it. Validated before it may replace canonical state. */
  source: unknown
  /** Origin of this contribution's facts (`authored` | `recorded` | `selfReported` | `neighborReported`). */
  origin?: Origin
  /**
   * Store it again even when it is what is stored already (a Rebuild): the contribution's rows
   * are rewritten and `contributionChanged` is true, so the drawing is made again.
   */
  force?: boolean
}

interface ObservationRow {
  id: string
  topology_id: string
  source_id: string
  captured_at: number
  status: string
  status_message: string | null
  graph_json: string | null
  node_count: number
  link_count: number
  port_count: number
  created_at: number
}

function rowToObservation(row: ObservationRow): TopologyObservation {
  return {
    id: row.id,
    topologyId: row.topology_id,
    sourceId: row.source_id,
    capturedAt: row.captured_at,
    status: row.status as ObservationStatus,
    ...(row.status_message !== null ? { statusMessage: row.status_message } : {}),
    source: row.graph_json ? (JSON.parse(row.graph_json) as unknown) : null,
    nodeCount: row.node_count,
    linkCount: row.link_count,
    portCount: row.port_count,
    createdAt: row.created_at,
  }
}

/**
 * Cheap counters that scan the parsed graph once. Stored on each row
 * so list endpoints don 't have to parse JSON.
 */
function countSource(source: SourceNetwork | null): {
  nodeCount: number
  linkCount: number
  portCount: number
} {
  if (!source) return { nodeCount: 0, linkCount: 0, portCount: 0 }
  let portCount = 0
  for (const node of Object.values(source.observation?.nodes ?? {})) {
    portCount += Object.keys(node.ports ?? {}).length
  }
  return {
    nodeCount: source.network.nodes.length,
    linkCount: source.network.links.length,
    portCount,
  }
}

export class ObservationsService {
  private db: Database

  constructor() {
    this.db = getDatabase()
  }

  /**
   * Record a new observation snapshot. Each call appends one row.
   * Retention / GC is handled separately (see `pruneOldObservations`).
   */
  async record(input: RecordObservationInput): Promise<TopologyObservation> {
    // Preserve the raw audit payload, but only a validated observation may replace
    // canonical state. Invalid is failed (not empty/partial): no retraction.
    const raw = input.source ?? null
    const normalized = raw === null ? null : normalizeObservationSource(raw)
    const status = normalized && !normalized.success ? 'failed' : input.status
    const statusMessage =
      normalized && !normalized.success
        ? [
            input.statusMessage,
            'Invalid observation: ' +
              normalized.error.issues
                .slice(0, 5)
                .map((issue) => issue.path.join('.'))
                .join(', '),
          ]
            .filter(Boolean)
            .join('; ')
        : input.statusMessage
    const canonical: SourceNetwork | null = normalized?.success ? normalized.data : null
    const id = await generateId()
    const now = timestamp()
    const { nodeCount, linkCount, portCount } = countSource(canonical)

    const sourceJson = raw === null ? null : JSON.stringify(raw)

    // Canonical contribution + audit row in ONE transaction so they can never
    // diverge: either both land or neither does. The contribution is the diagram's
    // source of truth; the audit row is its history twin. (ingestNetwork runs its own
    // transaction — Database.transaction nests it as a SAVEPOINT, so a failure here rolls back
    // both writes together.)
    let contributionChanged = false
    const persist = this.db.transaction(() => {
      contributionChanged = this.materializeContribution({
        ...input,
        status,
        source: canonical,
      })
      this.db
        .query(
          `INSERT INTO topology_observations (
            id, topology_id, source_id, captured_at, status, status_message,
            graph_json, node_count, link_count, port_count, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          id,
          input.topologyId,
          input.sourceId,
          input.capturedAt,
          status,
          statusMessage ?? null,
          sourceJson,
          nodeCount,
          linkCount,
          portCount,
          now,
        )
    })
    persist()

    // Enforce retention on write — the table is otherwise append-only and grew
    // unbounded (this method was never called). Cheap once the window is small;
    // a prune hiccup must never fail the record itself.
    try {
      this.pruneOldObservations()
    } catch (err) {
      console.warn('[Observations] prune failed:', err instanceof Error ? err.message : err)
    }

    return {
      id,
      topologyId: input.topologyId,
      sourceId: input.sourceId,
      capturedAt: input.capturedAt,
      status,
      ...(statusMessage !== undefined ? { statusMessage } : {}),
      source: raw,
      nodeCount,
      linkCount,
      portCount,
      createdAt: now,
      contributionChanged,
    }
  }

  /**
   * Project one snapshot into the canonical observed contribution.
   *
   * The contribution is keyed by `(topology_id, source_id = data_sources.id)` and
   * owned by its topology-purpose attach row (`attachment_id`), so detaching the
   * source cascades the contribution away. This is the SAME path for every source,
   * including a hand-drawn Manual source — its editor save records an observation
   * here (the human is the "scanner"), with no manual-specific branch. Skipped when:
   *   - `status === 'failed'` — a failed scan carries no information, so it must
   *     NOT replace the source's last-good contribution (C7);
   *   - the source isn't attached for the `topology` purpose (preview scans,
   *     metrics-only sources) — there is nothing to contribute to the graph;
   *   - this snapshot is OLDER than the stored contribution — out-of-order
   *     delivery (a slow scan landing after a newer one) must not regress the
   *     canonical state. Preserves the old `MAX(captured_at)` selection.
   * A non-failed snapshot with nothing observed is a malformed `empty`; it is
   * normalized to an empty network so a successful empty scan still retracts the
   * source's prior nodes (successful absence is real evidence).
   */
  private materializeContribution(
    input: Omit<RecordObservationInput, 'source'> & { source: SourceNetwork | null },
  ): boolean {
    if (input.status === 'failed') return false
    const attach = this.db
      .query(
        `SELECT tds.id AS attach_id
         FROM topology_data_sources tds
         WHERE tds.topology_id = ? AND tds.data_source_id = ? AND tds.purpose = 'topology'`,
      )
      .get(input.topologyId, input.sourceId) as { attach_id: string } | undefined
    if (!attach) return false
    // Out-of-order guard: never let a strictly older scan replace newer canonical
    // state (re-applying the same capturedAt is fine — idempotent replace).
    const existing = this.db
      .query(
        'SELECT last_ok_at, content_hash FROM contribution_source WHERE topology_id = ? AND source_id = ?',
      )
      .get(input.topologyId, input.sourceId) as
      | { last_ok_at: number | null; content_hash: string | null }
      | undefined
    if (existing?.last_ok_at != null && input.capturedAt < existing.last_ok_at) return false
    const source: SourceNetwork = input.source ?? { network: { nodes: [], links: [] } }
    const contentHash = contributionContentHash(source)
    // No-change gate: identical structural content → only refresh the
    // freshness columns; the decomposed rows are already correct, and the
    // caller can skip the revision bump (no re-resolve, no re-layout).
    if (
      !input.force &&
      existing &&
      existing.content_hash != null &&
      existing.content_hash === contentHash
    ) {
      this.db
        .query(
          'UPDATE contribution_source SET last_status = ?, last_ok_at = ? WHERE topology_id = ? AND source_id = ?',
        )
        .run(input.status, input.capturedAt, input.topologyId, input.sourceId)
      // Re-run adopt-or-mint even when the contribution is byte-identical: it is
      // idempotent (adopt reuses ids, refreshes last_seen_at), and a re-scan is
      // exactly the moment an entity dropped from the registry (a blank+rebuild
      // that produced identical content, or a lost/never-minted registry row)
      // must be re-established. The mapping now keys off these entities, so a
      // missing one would silently orphan a live binding.
      const syncNowNoChange = timestamp()
      adoptOrMintForGraph(input.topologyId, input.sourceId, this.db, syncNowNoChange, {
        complete: input.status === 'ok',
      })
      // Fix 2 (#547): skip the retire pass for partial scans. A partial enumeration
      // proves nothing about absence — only a COMPLETE scan (status === 'ok') that
      // did NOT report an entity is evidence the entity is gone. Running retire on a
      // partial would increment miss counters for every entity the incomplete scan
      // happened to miss, retiring live entities after 3 consecutive partials.
      if (input.status !== 'partial') {
        retireStaleEntities(input.topologyId, input.sourceId, syncNowNoChange, this.db)
      }
      return false
    }
    ingestNetwork(
      input.topologyId,
      input.sourceId,
      source,
      {
        attachmentId: attach.attach_id,
        lastStatus: input.status,
        lastOkAt: input.capturedAt,
        contentHash,
        ...(input.origin && { origin: input.origin }),
      },
      this.db,
    )
    // Registers from the post-ingest contribution rows (NOT `source`) so ports
    // synthesized from link endpoints get entities too — see adoptOrMintForGraph.
    const syncNow = timestamp()
    adoptOrMintForGraph(input.topologyId, input.sourceId, this.db, syncNow, {
      complete: input.status === 'ok',
    })
    // Fix 2 (#547): skip the retire pass for partial scans (see the no-change
    // path above for the full rationale). A partial enumeration proves nothing
    // about absence; only a complete scan missing an entity may retire it.
    if (input.status !== 'partial') {
      retireStaleEntities(input.topologyId, input.sourceId, syncNow, this.db)
    }
    return true
  }

  /** Last-good canonical state for merges; audit snapshots may be invalid or failed. */
  getContribution(topologyId: string, sourceId: string): SourceNetwork | null {
    return buildNetwork(topologyId, sourceId, this.db)
  }

  /**
   * Get the latest observation for each source attached to a topology —
   * INCLUDING a failed latest. Used by status / history surfaces, the editor's
   * per-source latest-snapshot view, and the probe-merge base (all of which want
   * the true latest from the audit log). The resolver no longer reads here — it
   * reads the canonical observed state from the contribution store.
   */
  latestPerSource(topologyId: string): TopologyObservation[] {
    // ROW_NUMBER (not MAX+join) so a same-millisecond capture_at tie resolves
    // deterministically to ONE row per source (latest captured, then highest
    // rowid = insert order) instead of returning both.
    const rows = this.db
      .query(
        `SELECT * FROM (
           SELECT t.*,
                  ROW_NUMBER() OVER (
                    PARTITION BY source_id ORDER BY captured_at DESC, rowid DESC
                  ) AS rn
           FROM topology_observations t
           WHERE topology_id = ?
         ) WHERE rn = 1
         ORDER BY captured_at DESC`,
      )
      .all(topologyId) as ObservationRow[]
    return rows.map(rowToObservation)
  }

  /**
   * Recent observations across all sources for a topology (history view).
   */
  listForTopology(topologyId: string, limit = 50): TopologyObservation[] {
    const rows = this.db
      .query(
        `SELECT * FROM topology_observations
         WHERE topology_id = ?
         ORDER BY captured_at DESC
         LIMIT ?`,
      )
      .all(topologyId, limit) as ObservationRow[]
    return rows.map(rowToObservation)
  }

  /**
   * Get a single observation by id.
   */
  get(id: string): TopologyObservation | null {
    const row = this.db.query('SELECT * FROM topology_observations WHERE id = ?').get(id) as
      | ObservationRow
      | undefined
    return row ? rowToObservation(row) : null
  }

  /**
   * Delete an observation explicitly.
   */
  delete(id: string): boolean {
    const result = this.db.query('DELETE FROM topology_observations WHERE id = ?').run(id)
    return result.changes > 0
  }

  /**
   * Clear one source's contribution to a topology: drop all its observation
   * snapshots. `resolve()` then re-stitches from the remaining sources, so
   * entities only this source asserted disappear by orphan sweep. Returns the
   * number of rows deleted. (Backstage-style mark-and-sweep; see
   * topology-ui-ia.md § "Per-source operations".)
   */
  deleteForSource(topologyId: string, sourceId: string): number {
    // Drop the canonical observed contribution too — `resolve()` reads that, not
    // the audit log, so clearing only the audit rows would leave the source's
    // nodes on the diagram. (Never touches the intrinsic: its source_id is
    // 'intrinsic', not a data-source id.) Detach also cascades this via the
    // attach-row FK; this covers the Clear-without-detach path.
    this.db
      .query('DELETE FROM contribution_source WHERE topology_id = ? AND source_id = ?')
      .run(topologyId, sourceId)
    const result = this.db
      .query('DELETE FROM topology_observations WHERE topology_id = ? AND source_id = ?')
      .run(topologyId, sourceId)
    return result.changes
  }

  /**
   * Retention (signal-streams.md): the topology stream keeps rows by AGE,
   * not by count — observations are the primary history that powers as-of
   * rendering and the timeline, so "10 per source" is replaced by a
   * retention window. A small per-source floor survives regardless of age
   * (a stable network that never changes must keep its evidence), and
   * failed-status rows still collapse to the latest one.
   *
   * Returns the count of rows deleted.
   */
  pruneOldObservations(retentionDays = 90, keepFloorPerSource = 3): number {
    const cutoff = timestamp() - retentionDays * 86_400_000
    // Successful (or partial / empty) rows: drop only rows that are BOTH
    // older than the window AND beyond the per-source floor.
    const ok = this.db
      .query(
        `DELETE FROM topology_observations
         WHERE id IN (
           SELECT id FROM (
             SELECT id, captured_at,
                    ROW_NUMBER() OVER (
                      PARTITION BY topology_id, source_id
                      ORDER BY captured_at DESC, rowid DESC
                    ) AS rn
             FROM topology_observations
             WHERE status != 'failed'
           ) ranked
           WHERE rn > ? AND captured_at < ?
         )`,
      )
      .run(keepFloorPerSource, cutoff)

    // Failed rows: keep only the most recent 1 per (topology, source).
    const failed = this.db
      .query(
        `DELETE FROM topology_observations
         WHERE id IN (
           SELECT id FROM (
             SELECT id,
                    ROW_NUMBER() OVER (
                      PARTITION BY topology_id, source_id
                      ORDER BY captured_at DESC, rowid DESC
                    ) AS rn
             FROM topology_observations
             WHERE status = 'failed'
           ) ranked
           WHERE rn > 1
         )`,
      )
      .run()

    return ok.changes + failed.changes
  }

  /**
   * Update the consecutive-failures hysteresis counter on the
   * topology_data_sources row. Called by whoever runs the actual scan.
   *
   * - successful scan → reset to 0, stamp last_ok_captured_at
   * - failed scan     → increment
   */
  updateHysteresis(
    topologyId: string,
    sourceId: string,
    outcome: 'ok' | 'failed',
    capturedAt?: number,
  ): void {
    if (outcome === 'ok') {
      this.db
        .query(
          `UPDATE topology_data_sources
           SET consecutive_failures = 0,
               last_ok_captured_at = COALESCE(?, last_ok_captured_at),
               updated_at = ?
           WHERE topology_id = ? AND data_source_id = ?`,
        )
        .run(capturedAt ?? null, timestamp(), topologyId, sourceId)
    } else {
      this.db
        .query(
          `UPDATE topology_data_sources
           SET consecutive_failures = consecutive_failures + 1,
               updated_at = ?
           WHERE topology_id = ? AND data_source_id = ?`,
        )
        .run(timestamp(), topologyId, sourceId)
    }
  }
}
