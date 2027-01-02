// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * The record the Server keeps beside a baked model. The model is the configuration the sources
 * and the project agree on, and it holds the attributes each device is recognized by (`address`,
 * `chassisId`, `sysName`, `mac`); what the merge said of each element (`ObservationLayer`) and the
 * entity ids the registry gave them live here, keyed by the model's element ids. The graph and the
 * scene are drawn from the model and carry none of it; Server features read the model and this
 * record, never the graph, for identity.
 */

import type { inputModel, NetworkModel } from '@shumoku/core'
import type { DeviceKeys } from '@shumoku/plugin-sdk'
import { segmentAddressesOf } from '@shumoku/plugin-sdk'
import { asEntityId, type EntityId, type ObservationLayer } from '../observation/types.js'

/** What a merged node is recognized by: its configuration's attributes and segment addresses. */
export type DeviceAttributes = Omit<DeviceKeys, 'vendorIds'>

export interface ResolvedEntities {
  /** Node element id → entity id. A bake names every node by its entity, so the two agree. */
  nodes: Record<string, EntityId>
  /** `${nodeId}:${portName}` → entity id. */
  ports: Record<string, EntityId>
  /** Link id → entity id (every merged link has an id). */
  links: Record<string, EntityId>
}

export interface ResolvedRecord {
  /** The merge's record: provenance, attachments, a source's own ids, per element. */
  observation: ObservationLayer
  entities: ResolvedEntities
}

/** The device attributes of every node of a merged model, by node id. */
export function deviceAttributesOf(model: NetworkModel): Record<string, DeviceAttributes> {
  const addresses = segmentAddressesOf(model.config)
  const out: Record<string, DeviceAttributes> = {}
  for (const node of model.config.nodes) {
    const held = addresses.get(node.id)
    out[node.id] = {
      ...(node.address && { address: node.address }),
      ...(held && held.length > 0 && { addresses: held }),
      ...(node.chassisId && { chassisId: node.chassisId }),
      ...(node.sysName && { sysName: node.sysName }),
      ...(node.mac && { mac: node.mac }),
    }
  }
  return out
}

/**
 * The registry entity of each element of a merged network. A node and a port are the entity the
 * merge clustered them by (`entityId` in the record, carried out of `resolveNetwork`). A link is
 * the entity registered for its two ends: each its port's entity, or its node's where the end
 * names no port (`linkEntities`, by the two entity ids joined by `|` in order). An element with
 * no entity is absent.
 */
export function elementEntities(
  config: inputModel.Network,
  observation: ObservationLayer,
  linkEntities: Readonly<Record<string, string>>,
): ResolvedEntities {
  const entities: ResolvedEntities = { nodes: {}, ports: {}, links: {} }
  for (const node of config.nodes) {
    const observed = observation.nodes?.[node.id]
    if (observed?.entityId) entities.nodes[node.id] = observed.entityId
    for (const [name, port] of Object.entries(observed?.ports ?? {})) {
      if (port.entityId) entities.ports[`${node.id}:${name}`] = port.entityId
    }
  }
  const endOf = (end: inputModel.Endpoint): string | undefined => {
    if (!('node' in end)) return undefined
    return end.port ? entities.ports[`${end.node}:${end.port}`] : entities.nodes[end.node]
  }
  for (const link of config.links) {
    const [a, b] = [endOf(link.endpoints[0]), endOf(link.endpoints[1])]
    if (!link.id || !a || !b) continue
    const linkEntity = linkEntities[[a, b].sort().join('|')]
    if (linkEntity) entities.links[link.id] = asEntityId(linkEntity)
  }
  return entities
}
