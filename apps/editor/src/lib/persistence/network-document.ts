// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only

import type { GraphSettings, Link, NetworkGraph, Node, NodePort, Subgraph } from '@shumoku/core'
import { z } from 'zod'

// The split a format v4 archive and the Editor's one-row-per-entity cache (DB v2-v6) kept: the
// graph's facts apart from its appearance. Read only to bring such data forward; the coordinates,
// port placements, group directions, node shapes and the colours, edges and dashes written on
// nodes, links and groups those stores held are accepted and dropped: the drawing decides them.

/** Stored owned port facts. */
export type TopologyNodePort = NodePort
/** Stored node facts. */
export type TopologyNode = Omit<Node, 'ports'> & {
  ports?: TopologyNodePort[]
}
/** Stored connection facts. */
export type TopologyLink = Link
/** Stored group facts. */
export type TopologySubgraph = Omit<Subgraph, 'style'> & { style?: never }
export type NetworkTopology = Omit<NetworkGraph, 'nodes' | 'links' | 'subgraphs' | 'settings'> & {
  settings?: never
  nodes: TopologyNode[]
  links: TopologyLink[]
  subgraphs?: TopologySubgraph[]
}

const idSchema = z.string().min(1)
const positionSchema = z.strictObject({ x: z.number().finite(), y: z.number().finite() })
const sizeSchema = z.strictObject({
  width: z.number().finite().positive(),
  height: z.number().finite().positive(),
})
const nonnegative = z.number().finite().nonnegative()
const directionSchema = z.enum(['TB', 'BT', 'LR', 'RL'])
const graphSettingsSchema = z.strictObject({
  direction: directionSchema.optional(),
  theme: z.enum(['light', 'dark']).optional(),
  nodeSpacing: nonnegative.optional(),
  rankSpacing: nonnegative.optional(),
  subgraphPadding: nonnegative.optional(),
  canvas: z
    .strictObject({
      preset: z
        .enum([
          'A0',
          'A1',
          'A2',
          'A3',
          'A4',
          'B0',
          'B1',
          'B2',
          'B3',
          'B4',
          'letter',
          'legal',
          'tabloid',
        ])
        .optional(),
      orientation: z.enum(['portrait', 'landscape']).optional(),
      width: z.number().finite().positive().optional(),
      height: z.number().finite().positive().optional(),
      dpi: z.number().finite().positive().optional(),
      fit: z.boolean().optional(),
      padding: nonnegative.optional(),
    })
    .optional(),
  legend: z
    .union([
      z.boolean(),
      z.strictObject({
        enabled: z.boolean().optional(),
        position: z.enum(['top-left', 'top-right', 'bottom-left', 'bottom-right']).optional(),
        showDeviceTypes: z.boolean().optional(),
        showBandwidth: z.boolean().optional(),
        showCableTypes: z.boolean().optional(),
        showVlans: z.boolean().optional(),
      }),
    ])
    .optional(),
  hideDisconnected: z.boolean().optional(),
})
const portPresentationSchema = z.strictObject({
  portId: idSchema,
  placement: z.strictObject({
    side: z.enum(['top', 'bottom', 'left', 'right']).optional(),
    order: z.number().finite().optional(),
  }),
})
export type PortPresentation = z.infer<typeof portPresentationSchema>
const portOverridesSchema = z.tuple([portPresentationSchema]).rest(portPresentationSchema)
// An older store's node and link styles: accepted, never composed.
const nodeStyleSchema = z.strictObject({
  fill: z.string().optional(),
  stroke: z.string().optional(),
  strokeWidth: nonnegative.optional(),
  strokeDasharray: z.string().optional(),
  textColor: z.string().optional(),
  fontSize: z.number().finite().positive().optional(),
  fontWeight: z.enum(['normal', 'bold']).optional(),
  opacity: z.number().finite().min(0).max(1).optional(),
})
const linkStyleSchema = z.strictObject({
  stroke: z.string().optional(),
  strokeWidth: nonnegative.optional(),
  strokeDasharray: z.string().optional(),
  opacity: z.number().finite().min(0).max(1).optional(),
  minLength: nonnegative.optional(),
})
/** A group's look is the drawing's, so an older store's colours and label placement are
 * accepted here and dropped on composition; only the padding is kept. */
const subgraphStyleSchema = z.strictObject({
  fill: z.string().optional(),
  stroke: z.string().optional(),
  strokeWidth: nonnegative.optional(),
  strokeDasharray: z.string().optional(),
  labelPosition: z.enum(['top', 'bottom', 'left', 'right']).optional(),
  labelFontSize: z.number().finite().positive().optional(),
  padding: nonnegative.optional(),
  nodeSpacing: nonnegative.optional(),
  rankSpacing: nonnegative.optional(),
})
// An older store's node shape: accepted, never composed.
const shapeSchema = z.enum([
  'rect',
  'rounded',
  'circle',
  'diamond',
  'hexagon',
  'cylinder',
  'stadium',
  'trapezoid',
])
const nodeFields = {
  nodeId: idSchema,
  position: positionSchema.optional(),
  size: sizeSchema.optional(),
  shape: shapeSchema.optional(),
  style: nodeStyleSchema.optional(),
  ports: portOverridesSchema.optional(),
}
const nodePresentationSchema = z.union([
  z.strictObject({ ...nodeFields, position: positionSchema }),
  z.strictObject({ ...nodeFields, size: sizeSchema }),
  z.strictObject({ ...nodeFields, shape: shapeSchema }),
  z.strictObject({ ...nodeFields, style: nodeStyleSchema }),
  z.strictObject({ ...nodeFields, ports: portOverridesSchema }),
])
const linkPresentationSchema = z.strictObject({ linkId: idSchema, style: linkStyleSchema })
const subgraphFields = {
  subgraphId: idSchema,
  style: subgraphStyleSchema.optional(),
  direction: directionSchema.optional(),
}
const subgraphPresentationSchema = z.union([
  z.strictObject({ ...subgraphFields, style: subgraphStyleSchema }),
  z.strictObject({ ...subgraphFields, direction: directionSchema }),
])

/** Saved appearance. At least one field is required. An older store's geometry and port
 * placements are accepted here and dropped on composition. */
export type NodePresentation = z.infer<typeof nodePresentationSchema>
export type LinkPresentation = z.infer<typeof linkPresentationSchema>
export type SubgraphPresentation = z.infer<typeof subgraphPresentationSchema>

/** Explicit graph settings and per-entity display overrides. Omitted values use existing defaults. */
export interface NetworkPresentation {
  settings?: GraphSettings
  nodes: NodePresentation[]
  links: LinkPresentation[]
  subgraphs: SubgraphPresentation[]
}
/** Stored topology and presentation. Envelope, graph, archive, database and package
 * versions are independent contracts. */
export interface NetworkDocument {
  schemaVersion: '3'
  topology: NetworkTopology
  presentation: NetworkPresentation
}

function assertUnique(ids: Iterable<string>, kind: string): void {
  const seen = new Set<string>()
  for (const id of ids) {
    idSchema.parse(id)
    if (seen.has(id)) throw new Error(`Duplicate ${kind}: ${id}`)
    seen.add(id)
  }
}
function assertNoPresentation(value: object, fields: string[], kind: string): void {
  if (fields.some((field) => Object.hasOwn(value, field))) {
    throw new Error(`Topology ${kind} contains presentation data`)
  }
}

function parseGraphSettings(value: unknown): GraphSettings {
  const raw = graphSettingsSchema.parse(value)
  const out: GraphSettings = {}
  if (raw.direction !== undefined) out.direction = raw.direction
  if (raw.theme !== undefined) out.theme = raw.theme
  if (raw.nodeSpacing !== undefined) out.nodeSpacing = raw.nodeSpacing
  if (raw.rankSpacing !== undefined) out.rankSpacing = raw.rankSpacing
  if (raw.subgraphPadding !== undefined) out.subgraphPadding = raw.subgraphPadding
  if (raw.hideDisconnected !== undefined) out.hideDisconnected = raw.hideDisconnected
  if (raw.canvas !== undefined) {
    const canvas: NonNullable<GraphSettings['canvas']> = {}
    if (raw.canvas.preset !== undefined) canvas.preset = raw.canvas.preset
    if (raw.canvas.orientation !== undefined) canvas.orientation = raw.canvas.orientation
    if (raw.canvas.width !== undefined) canvas.width = raw.canvas.width
    if (raw.canvas.height !== undefined) canvas.height = raw.canvas.height
    if (raw.canvas.dpi !== undefined) canvas.dpi = raw.canvas.dpi
    if (raw.canvas.fit !== undefined) canvas.fit = raw.canvas.fit
    if (raw.canvas.padding !== undefined) canvas.padding = raw.canvas.padding
    out.canvas = canvas
  }
  if (raw.legend !== undefined) {
    if (typeof raw.legend === 'boolean') {
      out.legend = raw.legend
    } else {
      const legend: Exclude<NonNullable<GraphSettings['legend']>, boolean> = {}
      if (raw.legend.enabled !== undefined) legend.enabled = raw.legend.enabled
      if (raw.legend.position !== undefined) legend.position = raw.legend.position
      if (raw.legend.showDeviceTypes !== undefined)
        legend.showDeviceTypes = raw.legend.showDeviceTypes
      if (raw.legend.showBandwidth !== undefined) legend.showBandwidth = raw.legend.showBandwidth
      if (raw.legend.showCableTypes !== undefined) legend.showCableTypes = raw.legend.showCableTypes
      if (raw.legend.showVlans !== undefined) legend.showVlans = raw.legend.showVlans
      out.legend = legend
    }
  }
  return out
}

/** Validate and copy unknown presentation data.
 * @throws For unknown fields, duplicate IDs, invalid geometry, shape, style or settings.
 * References to topology are checked during composition. Colors and dash patterns
 * retain the renderer's string vocabulary; numeric style values must be finite.
 */
export function parseNetworkPresentation(value: unknown): NetworkPresentation {
  const parsed = z
    .strictObject({
      settings: graphSettingsSchema.optional(),
      nodes: z.array(nodePresentationSchema),
      links: z.array(linkPresentationSchema),
      subgraphs: z.array(subgraphPresentationSchema),
    })
    .parse(value)
  for (const node of parsed.nodes) {
    assertUnique(
      (node.ports ?? []).map((port) => port.portId),
      'port presentation',
    )
  }
  assertUnique(
    parsed.nodes.map((entry) => entry.nodeId),
    'node presentation',
  )
  assertUnique(
    parsed.links.map((entry) => entry.linkId),
    'link presentation',
  )
  assertUnique(
    parsed.subgraphs.map((entry) => entry.subgraphId),
    'subgraph presentation',
  )
  const { settings, ...rest } = parsed
  return {
    ...rest,
    ...(settings !== undefined && { settings: parseGraphSettings(settings) }),
  }
}

/** A node is all facts: its look is the drawing's, so nothing is split off.
 * @throws For invalid IDs, removed rank or uncloneable values. Reactive callers must provide a
 * plain snapshot.
 */
export function separateNodePresentation(node: Node): {
  node: TopologyNode
  presentation?: NodePresentation
} {
  const facts = structuredClone(node)
  idSchema.parse(facts.id)
  if (Object.hasOwn(facts, 'rank')) throw new Error('Node.rank is no longer supported')
  assertUnique(
    (facts.ports ?? []).map((port) => port.id),
    'topology port',
  )
  return { node: facts }
}
/** Compose an independent runtime node without changing stored payloads.
 * @throws For presentation in topology, removed rank, invalid IDs/overrides or
 * a presentation referring to another node.
 */
export function combineNodePresentation(node: TopologyNode, presentation?: NodePresentation): Node {
  assertNoPresentation(node, ['position', 'size', 'shape', 'style'], 'node')
  idSchema.parse(node.id)
  if (Object.hasOwn(node, 'rank')) throw new Error('Node.rank is no longer supported')
  assertUnique(
    (node.ports ?? []).map((port) => port.id),
    'topology port',
  )
  for (const port of node.ports ?? []) assertNoPresentation(port, ['placement'], 'port')
  if (!presentation) return structuredClone(node)
  // Coordinates, port placements, shapes and styles an older store kept are checked and dropped:
  // the drawing decides them.
  const { nodeId, ports } = nodePresentationSchema.parse(presentation)
  if (nodeId !== node.id) throw new Error('Node presentation ID does not match node')
  assertUnique(
    (ports ?? []).map((port) => port.portId),
    'port presentation',
  )
  for (const port of ports ?? []) {
    if (!node.ports?.some((p) => p.id === port.portId))
      throw new Error(`Missing presentation port: ${port.portId}`)
  }
  return structuredClone(node)
}

/** A connection is all facts: its look is the drawing's, so nothing is split off. */
export function separateLinkPresentation(link: Link): {
  link: TopologyLink
  presentation?: LinkPresentation
} {
  const facts = structuredClone(link)
  if (facts.id !== undefined) idSchema.parse(facts.id)
  return { link: facts }
}
/** Compose a connection; the style an older store kept beside it is checked and dropped.
 * @throws For style in topology, an invalid stored style/ID, or a mismatched target ID.
 */
export function combineLinkPresentation(link: TopologyLink, presentation?: LinkPresentation): Link {
  assertNoPresentation(link, ['style'], 'link')
  if (link.id !== undefined) idSchema.parse(link.id)
  if (presentation) {
    const parsed = linkPresentationSchema.parse(presentation)
    if (parsed.linkId !== link.id) throw new Error('Link presentation ID does not match link')
  }
  return structuredClone(link)
}
/** Split group style from facts.
 * @throws For invalid group IDs or display values.
 */
export function separateSubgraphPresentation(subgraph: Subgraph): {
  subgraph: TopologySubgraph
  presentation?: SubgraphPresentation
} {
  const { style, ...facts } = structuredClone(subgraph)
  idSchema.parse(facts.id)
  return {
    subgraph: facts,
    ...(style === undefined
      ? {}
      : { presentation: subgraphPresentationSchema.parse({ subgraphId: facts.id, style }) }),
  }
}
/** Compose an independent group with its display override.
 * @throws For style/direction/bounds in topology, invalid display/ID, or a mismatched target ID.
 */
export function combineSubgraphPresentation(
  subgraph: TopologySubgraph,
  presentation?: SubgraphPresentation,
): Subgraph {
  assertNoPresentation(subgraph, ['style', 'direction', 'bounds'], 'subgraph')
  idSchema.parse(subgraph.id)
  if (!presentation) return structuredClone(subgraph)
  // A group's direction and look an older store kept are dropped: the drawing decides them itself.
  const { subgraphId, style } = subgraphPresentationSchema.parse(presentation)
  if (subgraphId !== subgraph.id)
    throw new Error('Subgraph presentation ID does not match subgraph')
  return {
    ...structuredClone(subgraph),
    ...(style?.padding !== undefined && { style: { padding: style.padding } }),
  }
}

/** Separate the graph settings and a group's padding from facts; physical records are copied unchanged.
 * @throws For duplicate/invalid IDs, removed rank, invalid display
 * values or uncloneable inputs such as reactive proxies.
 * @example
 * const json = JSON.stringify(separateNetworkGraph(graph))
 */
export function separateNetworkGraph(graph: NetworkGraph): NetworkDocument {
  const { nodes, links, subgraphs, settings, ...rest } = structuredClone(graph)
  assertUnique(
    nodes.map((node) => node.id),
    'topology node',
  )
  assertUnique(
    links.flatMap((link) => (link.id === undefined ? [] : [link.id])),
    'topology link',
  )
  assertUnique(
    (subgraphs ?? []).map((group) => group.id),
    'topology subgraph',
  )
  const nodeParts = nodes.map(separateNodePresentation)
  const linkParts = links.map(separateLinkPresentation)
  const subgraphParts = subgraphs?.map(separateSubgraphPresentation)
  return {
    schemaVersion: '3',
    topology: {
      ...rest,
      nodes: nodeParts.map((entry) => entry.node),
      links: linkParts.map((entry) => entry.link),
      ...(subgraphParts === undefined
        ? {}
        : { subgraphs: subgraphParts.map((entry) => entry.subgraph) }),
    },
    presentation: {
      ...(settings === undefined ? {} : { settings: parseGraphSettings(settings) }),
      nodes: nodeParts.flatMap((entry) => (entry.presentation ? [entry.presentation] : [])),
      links: linkParts.flatMap((entry) => (entry.presentation ? [entry.presentation] : [])),
      subgraphs: (subgraphParts ?? []).flatMap((entry) =>
        entry.presentation ? [entry.presentation] : [],
      ),
    },
  }
}

/** Compose an independent graph for existing layout, renderer and editor consumers.
 * This checks the presentation boundary, not the entire topology schema.
 * @throws For unsupported versions, duplicate/invalid IDs, presentation in topology,
 * removed rank, invalid overrides or stale references.
 * @example
 * const graph = combineNetworkDocument(document)
 * // Persist edits explicitly with separateNetworkGraph(graph).
 */
export function combineNetworkDocument(document: NetworkDocument): NetworkGraph {
  if (document.schemaVersion !== '3') throw new Error('Unsupported network document version')
  const presentation = parseNetworkPresentation(document.presentation)
  const topology = structuredClone(document.topology)
  assertNoPresentation(topology, ['settings'], 'graph')
  assertUnique(
    topology.nodes.map((node) => node.id),
    'topology node',
  )
  assertUnique(
    topology.links.flatMap((link) => (link.id === undefined ? [] : [link.id])),
    'topology link',
  )
  assertUnique(
    (topology.subgraphs ?? []).map((group) => group.id),
    'topology subgraph',
  )
  const nodes = new Map(presentation.nodes.map((entry) => [entry.nodeId, entry]))
  const links = new Map(presentation.links.map((entry) => [entry.linkId, entry]))
  const subgraphs = new Map(presentation.subgraphs.map((entry) => [entry.subgraphId, entry]))
  const result: NetworkGraph = {
    ...topology,
    ...(presentation.settings === undefined ? {} : { settings: presentation.settings }),
    nodes: topology.nodes.map((node) => {
      const combined = combineNodePresentation(node, nodes.get(node.id))
      nodes.delete(node.id)
      return combined
    }),
    links: topology.links.map((link) => {
      const combined = combineLinkPresentation(
        link,
        link.id === undefined ? undefined : links.get(link.id),
      )
      if (link.id !== undefined) links.delete(link.id)
      return combined
    }),
    ...(topology.subgraphs === undefined
      ? {}
      : {
          subgraphs: topology.subgraphs.map((group) => {
            const combined = combineSubgraphPresentation(group, subgraphs.get(group.id))
            subgraphs.delete(group.id)
            return combined
          }),
        }),
  }
  for (const [kind, entries] of [
    ['node', nodes],
    ['link', links],
    ['subgraph', subgraphs],
  ] as const) {
    if (entries.size > 0)
      throw new Error(`Missing presentation ${kind}: ${entries.keys().next().value}`)
  }
  return result
}
