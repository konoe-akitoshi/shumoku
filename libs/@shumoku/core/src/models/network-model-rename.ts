// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only
// For commercial licensing, contact: contact@shumoku.dev

import type * as input from '../input/model.js'
import type { DrawingLayer, NetworkModel, ObservationLayer } from './network-model.js'

/** New ids for a model's nodes and links, by their current ids. */
export interface ElementIds {
  readonly nodes: ReadonlyMap<string, string>
  readonly links: ReadonlyMap<string, string>
}

/**
 * The model and its record with nodes and links renamed, everywhere they are named: a node's id
 * and the host it names, the nodes of a redundancy set, a segment's addresses, a link's id and
 * the nodes its ends name, and the keys of the drawing (its order included) and of the record.
 * A merged network is named so before it is drawn (the Server names each element by its registry
 * entity), so the drawing and everything made from it carry those ids from the start.
 *
 * A new id another element already has is not taken: that element keeps its id, so no two
 * elements ever share one.
 */
export function renameElements(
  model: NetworkModel,
  observation: ObservationLayer,
  ids: ElementIds,
): { model: NetworkModel; observation: ObservationLayer } {
  const nodeIds = taken(
    model.config.nodes.map((n) => n.id),
    ids.nodes,
  )
  const linkIds = taken(
    model.config.links.flatMap((l) => (l.id ? [l.id] : [])),
    ids.links,
  )
  if (nodeIds.size === 0 && linkIds.size === 0) return { model, observation }
  const node = (id: string) => nodeIds.get(id) ?? id
  const link = (id: string) => linkIds.get(id) ?? id

  const config: input.Network = {
    ...model.config,
    nodes: model.config.nodes.map((n) => ({
      ...n,
      id: node(n.id),
      ...(n.host !== undefined && { host: node(n.host) }),
    })),
    links: model.config.links.map((l) => ({
      ...l,
      ...(l.id !== undefined && { id: link(l.id) }),
      endpoints: [end(l.endpoints[0], node), end(l.endpoints[1], node)],
    })),
    ...(model.config.redundancy && {
      redundancy: model.config.redundancy.map((r) => ({ ...r, nodes: r.nodes.map(node) })),
    }),
    ...(model.config.segments && {
      segments: model.config.segments.map((s) =>
        s.addresses ? { ...s, addresses: rekey(s.addresses, node) } : s,
      ),
    }),
  }
  const drawing: DrawingLayer | undefined = model.drawing && {
    ...model.drawing,
    ...(model.drawing.nodes && { nodes: rekey(model.drawing.nodes, node) }),
    ...(model.drawing.links && { links: rekey(model.drawing.links, link) }),
    ...(model.drawing.order && {
      order: Object.fromEntries(
        Object.entries(model.drawing.order).map(([frame, list]) => [frame, list.map(node)]),
      ),
    }),
  }
  return {
    model: { ...model, config, ...(drawing && { drawing }) },
    observation: {
      ...observation,
      ...(observation.nodes && { nodes: rekey(observation.nodes, node) }),
      ...(observation.links && { links: rekey(observation.links, link) }),
    },
  }
}

/**
 * The renames that leave every element with an id no other element has, judged on the ids they
 * end with: a rename whose target another element ends with is dropped (the later one in the
 * list, or the one that renames when only one of the two does), until none collide. Judging each
 * rename on its own was not enough: `A→B` taken on the strength of `B→E`, then `B→E` refused,
 * left two nodes named `B`.
 */
function taken(
  current: readonly string[],
  wanted: ReadonlyMap<string, string>,
): Map<string, string> {
  const accepted = new Map<string, string>()
  for (const id of current) {
    const next = wanted.get(id)
    if (next !== undefined && next !== id) accepted.set(id, next)
  }
  for (let collided = true; collided; ) {
    collided = false
    const holder = new Map<string, string>()
    for (const id of current) {
      const final = accepted.get(id) ?? id
      const other = holder.get(final)
      if (other === undefined) {
        holder.set(final, id)
        continue
      }
      // drop a rename that makes the collision: this one's if it renames, else the other's
      if (accepted.delete(id) || accepted.delete(other)) collided = true
      break
    }
  }
  return accepted
}

function end(e: input.Endpoint, node: (id: string) => string): input.Endpoint {
  return 'node' in e ? { ...e, node: node(e.node) } : e
}

function rekey<T>(
  record: Readonly<Record<string, T>>,
  key: (id: string) => string,
): Record<string, T> {
  return Object.fromEntries(Object.entries(record).map(([k, v]) => [key(k), v]))
}
