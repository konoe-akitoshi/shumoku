// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Post-resolve display filters.
 *
 * These run on the FULLY-RESOLVED graph (after `resolve()` has folded every
 * source + the project overlay) — never on a single source's contribution.
 * Degree is only defined on the merged graph: a node link-less in one source
 * may be linked by another, so a per-source evaluation would wrongly drop it.
 */

import { type NetworkGraph, type NetworkModel, toNetworkGraph } from '@shumoku/core'

/**
 * Drop every node that has no incident link (degree 0).
 *
 * Flat by design: degree is the ONLY criterion. We deliberately do NOT branch
 * on `provenance.state` (discovered-only / confirmed / intrinsic-only) or on
 * metrics bindings — any exemption would re-introduce a "these nodes are
 * special" layer, which the all-sources-equal model rejects. "Hide
 * disconnected" means hide disconnected: a metrics-bound device with no
 * observed link disappears while the toggle is on and reappears the moment
 * any source observes a link to it. An operator who wants a link-less node to
 * stay visible leaves the toggle off (or gives the node its real link).
 *
 * Pure: returns a new graph; never mutates the input. A degree-0 node has no
 * links by definition, so no link pruning is needed.
 */
export function filterDisconnected(graph: NetworkGraph): NetworkGraph {
  const degree = new Map<string, number>()
  for (const link of graph.links) {
    const from = link.from?.node
    const to = link.to?.node
    if (from) degree.set(from, (degree.get(from) ?? 0) + 1)
    if (to) degree.set(to, (degree.get(to) ?? 0) + 1)
  }

  const nodes = graph.nodes.filter((n) => (degree.get(n.id) ?? 0) > 0)

  if (nodes.length === graph.nodes.length) return graph
  return { ...graph, nodes }
}

/**
 * The model as the display shows it: without its disconnected nodes when the project's drawing
 * asks to hide them (`drawing.settings.hideDisconnected`), else the model itself. What a bake
 * keeps is the whole merged model; this is applied where a picture of it is made (the scene, the
 * graph the web UI reads), so features that read the model (the device list, what a device read
 * reads) still see a device that is hidden only because nothing is known to link to it yet.
 */
export function shownModel(model: NetworkModel): NetworkModel {
  if (model.drawing?.settings?.hideDisconnected !== true) return model
  const kept = new Set(filterDisconnected(toNetworkGraph(model)).nodes.map((n) => n.id))
  if (kept.size === model.config.nodes.length) return model
  return {
    ...model,
    config: { ...model.config, nodes: model.config.nodes.filter((n) => kept.has(n.id)) },
  }
}
