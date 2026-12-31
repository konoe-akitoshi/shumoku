// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only
// For commercial licensing, contact: contact@shumoku.dev

import { CORE_SCHEMA, dump, load, mergeTag } from 'js-yaml'
import { checkNetwork, NetworkInputError } from '../input/check.js'
import type * as input from '../input/model.js'
import type { NetworkModel } from './network-model.js'

/** YAML 1.2's core schema, with the merge keys (`<<`) js-yaml 4 read by default. */
const networkSchema = CORE_SCHEMA.withTags(mergeTag)

/**
 * Reads a network YAML into a model that holds it as its configuration. A network that cannot be
 * read as written throws a `NetworkInputError` listing every issue in it.
 */
export function readNetworkModel(text: string): NetworkModel {
  let value: unknown
  try {
    value = load(text, { schema: networkSchema })
  } catch (e) {
    const mark = (e as { mark?: { line: number; column: number } }).mark
    const where = mark ? `line ${mark.line + 1}, column ${mark.column + 1}` : 'yaml'
    throw new NetworkInputError([
      { path: where, message: (e as { reason?: string }).reason ?? String(e) },
    ])
  }
  const issues = checkNetwork(value)
  if (issues.length > 0) throw new NetworkInputError(issues)
  return { config: withPortNames(value as input.Network) }
}

/** A port YAML read as a number, such as `port: 1` or `name: 1`, is named by that number. */
function withPortNames(config: input.Network): input.Network {
  const numbered = (v: unknown) => typeof v === 'number'
  const endsNumbered = config.links.some((l) =>
    l.endpoints.some((e) => 'node' in e && numbered(e.port)),
  )
  const portsNumbered = config.nodes.some((n) => n.ports?.some((p) => numbered(p.name)))
  if (!endsNumbered && !portsNumbered) return config
  return {
    ...config,
    nodes: config.nodes.map((n) =>
      n.ports?.some((p) => numbered(p.name))
        ? { ...n, ports: n.ports.map((p) => ({ ...p, name: String(p.name) })) }
        : n,
    ),
    links: config.links.map((l) => ({
      ...l,
      endpoints: l.endpoints.map((e) =>
        'node' in e && numbered(e.port) ? { ...e, port: String(e.port) } : e,
      ) as unknown as input.Link['endpoints'],
    })),
  }
}

/** Writes a model's configuration as the network YAML. Its drawing is not written. */
export function writeNetworkModel(model: NetworkModel): string {
  return dump(model.config, { lineWidth: 100, noRefs: true })
}
