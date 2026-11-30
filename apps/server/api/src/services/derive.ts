// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * The pure half of a bake: resolve the sources into one model, filter what the display hides,
 * and draw. `derive-worker.ts` runs it in a Worker; this file has no Worker in it so it can be
 * called, and tested, directly.
 */

import {
  type NetworkModel,
  type ObservationLayer,
  renameElements,
  resolveNetwork,
  type ScopeFilter,
  type SourceNetwork,
  type SourceSnapshot,
  toNetworkGraph,
} from '@shumoku/core'
import { drawNetworkScene } from '@shumoku/renderer/static'
import { filterDisconnected } from './display-filter.js'
import { elementEntities } from './resolved-record.js'
import type { DeriveResult } from './topology.js'

export interface DeriveRequest {
  /** The project's own contribution: its configuration, curation and drawing. */
  project: SourceNetwork
  /** The registry's entities for the project's nodes and ports, as a snapshot's `entities`. */
  projectEntities?: SourceSnapshot['entities']
  /** The registry's link entities by the two ends they join (`readLinkEntities`). */
  linkEntities?: Readonly<Record<string, string>>
  snapshots: SourceSnapshot[]
  scope?: ScopeFilter
  hideDisconnected: boolean
}

/**
 * Resolves and draws. What a bake keeps is the merged model and its record: the model is named by
 * the registry's entities, the record holds what the merge said of each element and those
 * entities. The drawing reads the model, not a graph: the order a person put siblings in
 * (`drawing.order`) rides through `resolveNetwork` and is read by the engine itself, so the
 * Server's picture of a model is the Editor's. The graph the web UI reads is drawn from the same
 * model afterwards (`toNetworkGraph`), so it, the scene and the record name the same elements.
 */
export function derive(
  req: DeriveRequest,
  onStage: (stage: 'resolve' | 'layout') => void = () => {},
): DeriveResult {
  onStage('resolve')
  const resolved = resolveNetwork(req.project, req.snapshots, {
    scope: req.scope,
    ...(req.projectEntities && { projectEntities: req.projectEntities }),
  })
  // Every element is named by its registry entity before anything is drawn, so the model, the
  // scene and the record carry those ids from the start and stay the same from one bake to the
  // next (a merged node otherwise has a `discovered:N` id that moves with the order of sources).
  const linkEntities = req.linkEntities ?? {}
  const entities = elementEntities(resolved.model.config, resolved.observation, linkEntities)
  const named = renameElements(resolved.model, resolved.observation, {
    nodes: new Map(Object.entries(entities.nodes)),
    links: new Map(Object.entries(entities.links)),
  })
  const merged = nameUnnamed(named.model, named.observation)
  // The nodes the display hides are left out of the model kept, and of its record.
  const kept = req.hideDisconnected
    ? new Set(filterDisconnected(toNetworkGraph(merged)).nodes.map((n) => n.id))
    : undefined
  const model: NetworkModel = kept
    ? {
        ...merged,
        config: { ...merged.config, nodes: merged.config.nodes.filter((n) => kept.has(n.id)) },
      }
    : merged
  const observation: ObservationLayer =
    kept && named.observation.nodes
      ? { ...named.observation, nodes: keep(named.observation.nodes, kept) }
      : named.observation

  onStage('layout')
  const scene = drawNetworkScene(model)
  return {
    model,
    scene,
    observation,
    entities: elementEntities(model.config, observation, linkEntities),
  }
}

/**
 * A label is the name a person gives; the sources' readings never write one. A node nobody has
 * named is shown by what its devices report, most readable first: the name the device gives
 * itself, the name a neighbour reported for it, its address, its chassis id, its MAC.
 */
export function nameUnnamed(model: NetworkModel, observation: ObservationLayer): NetworkModel {
  if (model.config.nodes.every((n) => n.label)) return model
  const reportedName = (id: string): string | undefined => {
    const name = observation.nodes?.[id]?.metadata?.['reportedName']
    return typeof name === 'string' && name ? name : undefined
  }
  const nodes = model.config.nodes.map((n) => {
    if (n.label) return n
    const label = n.sysName || reportedName(n.id) || n.address || n.chassisId || n.mac
    return label ? { ...n, label } : n
  })
  return { ...model, config: { ...model.config, nodes } }
}

function keep<T>(record: Readonly<Record<string, T>>, ids: ReadonlySet<string>): Record<string, T> {
  return Object.fromEntries(Object.entries(record).filter(([id]) => ids.has(id)))
}
