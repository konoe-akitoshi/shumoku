import type { inputModel } from '@shumoku/core'
import {
  buildIdentity,
  type DataSourcePlugin,
  type Host,
  type OriginNetwork,
  type PluginOrigin,
  type TopologyCapable,
} from '@shumoku/plugin-sdk'
import type { Attachment, ObservationLayer, SourceNetwork } from '../observation/types.js'
import { hasHostsCapability, hasMetricsCapability } from '../plugins/types.js'

type NodeObservationEntry = NonNullable<ObservationLayer['nodes']>[string]

const boundTo = (attachments: readonly Attachment[] | undefined, sourceId: string) =>
  attachments?.some((a) => a.kind === 'metrics-binding' && a.sourceId === sourceId) ?? false

/** Opt-in binding from a source's own topology IDs to its own host IDs.
 * Instance IDs come from the server; plugin type names never identify bindings.
 * Human overrides/suppressions remain authoritative in the entity-keyed mapping store. */
export function bindSourceHosts(
  source: SourceNetwork,
  hosts: Host[],
  sourceId: string,
): SourceNetwork {
  const observed: Record<string, NodeObservationEntry> = { ...source.observation?.nodes }
  for (const node of source.network.nodes) {
    const matches = hosts.filter((h) => h.id === node.id)
    const host = matches.length === 1 ? matches[0] : undefined
    if (!host) continue
    const entry = observed[node.id] ?? {}
    // Every port the source names: written on the node, or seen in its observation.
    const written = new Map(node.ports?.map((p) => [p.name, p]))
    const names = new Set([...written.keys(), ...Object.keys(entry.ports ?? {})])
    const ports = Object.fromEntries(
      [...names].map((name) => {
        const port = entry.ports?.[name] ?? {}
        if (boundTo(port.attachments, sourceId)) return [name, port]
        // The port's name is its interface name; the binding keys on it (plus the port's MAC
        // and the source's ifIndex, so a provider-side rename still re-resolves).
        const interfaceIdentity = buildIdentity({
          ifName: name,
          mac: written.get(name)?.mac,
          ifIndex: port.ifIndex,
        })
        const binding: Attachment = {
          kind: 'metrics-binding',
          sourceId,
          interfaceName: written.get(name)?.interfaceName ?? name,
          ...(interfaceIdentity && { interfaceIdentity }),
        }
        return [name, { ...port, attachments: [...(port.attachments ?? []), binding] }]
      }),
    )
    const binding: Attachment = {
      kind: 'metrics-binding',
      sourceId,
      hostId: host.id,
      hostName: host.name,
    }
    observed[node.id] = {
      ...entry,
      attachments: boundTo(entry.attachments, sourceId)
        ? (entry.attachments ?? [])
        : [...(entry.attachments ?? []), binding],
      ...(Object.keys(ports).length > 0 && { ports }),
    }
  }
  return { ...source, observation: { ...source.observation, nodes: observed } }
}

export async function fetchSourceTopology(
  plugin: DataSourcePlugin & TopologyCapable,
  sourceId: string,
  options?: Record<string, unknown>,
): Promise<OriginNetwork[]> {
  const networks = await plugin.fetchTopology(options)
  if (
    options?.['autoBindMetrics'] !== true ||
    !hasHostsCapability(plugin) ||
    !hasMetricsCapability(plugin)
  )
    return networks
  const hosts = await plugin.getHosts()
  return networks.map((entry) => ({
    origin: entry.origin,
    source: bindSourceHosts(entry.source, hosts, sourceId),
  }))
}

const ORIGIN_PRECEDENCE: Record<PluginOrigin, number> = {
  selfReported: 3,
  recorded: 2,
  neighborReported: 1,
}

function mergePorts(
  base: readonly inputModel.Port[] | undefined,
  incoming: readonly inputModel.Port[] | undefined,
): inputModel.Port[] | undefined {
  if (!base?.length && !incoming?.length) return undefined
  const byName = new Map<string, inputModel.Port>()
  for (const port of base ?? []) byName.set(port.name, port)
  for (const port of incoming ?? []) {
    const prev = byName.get(port.name)
    byName.set(port.name, prev ? { ...port, ...prev } : port)
  }
  return [...byName.values()]
}

function mergeNode(base: inputModel.Node, incoming: inputModel.Node): inputModel.Node {
  const ports = mergePorts(base.ports, incoming.ports)
  return {
    ...incoming,
    ...base,
    ...(ports && { ports }),
  }
}

function mergeNodeObservation(
  base: NodeObservationEntry,
  incoming: NodeObservationEntry,
): NodeObservationEntry {
  const vendorIds =
    base.vendorIds || incoming.vendorIds ? { ...incoming.vendorIds, ...base.vendorIds } : undefined
  const metadata =
    base.metadata || incoming.metadata ? { ...incoming.metadata, ...base.metadata } : undefined
  const ports = base.ports || incoming.ports ? { ...incoming.ports, ...base.ports } : undefined
  const attachments =
    base.attachments || incoming.attachments
      ? [...(base.attachments ?? []), ...(incoming.attachments ?? [])]
      : undefined
  return {
    ...incoming,
    ...base,
    ...(vendorIds && { vendorIds }),
    ...(metadata && { metadata }),
    ...(ports && { ports }),
    ...(attachments && { attachments }),
  }
}

/**
 * Bridge origin-separated networks from one plugin sync into a single `SourceNetwork` +
 * representative `PluginOrigin` for the existing contribution store and resolver.
 *
 * Same node id across networks in one sync denotes the same device, so nodes and observations
 * with the same id are merged (preferring `selfReported` > `recorded` > `neighborReported`).
 */
export function collapseOriginNetworks(networks: readonly OriginNetwork[]): {
  source: SourceNetwork
  origin: PluginOrigin
} {
  if (networks.length === 0) {
    return { source: { network: { nodes: [], links: [] } }, origin: 'selfReported' }
  }
  const first = networks[0]
  if (networks.length === 1 && first) {
    return { source: first.source, origin: first.origin }
  }

  // Order highest-precedence origin first so `mergeNode` prefers selfReported > recorded > neighborReported.
  const ordered = [...networks].sort(
    (a, b) => ORIGIN_PRECEDENCE[b.origin] - ORIGIN_PRECEDENCE[a.origin],
  )
  const hasSelf = networks.some((n) => n.origin === 'selfReported')
  const hasNeighbor = networks.some((n) => n.origin === 'neighborReported')
  const origin: PluginOrigin = hasSelf
    ? 'selfReported'
    : hasNeighbor
      ? 'neighborReported'
      : 'recorded'

  const nodesById = new Map<string, inputModel.Node>()
  const groupsById = new Map<string, inputModel.Group>()
  const links: inputModel.Link[] = []
  const seenLinkIds = new Set<string>()
  const segments: inputModel.Segment[] = []
  const routingDomains: inputModel.RoutingDomain[] = []
  const connections: inputModel.Connection[] = []
  const redundancy: inputModel.Redundancy[] = []
  const terminations: inputModel.Termination[] = []

  const obsNodes: Record<string, NodeObservationEntry> = {}
  const obsLinks: Record<string, NonNullable<ObservationLayer['links']>[string]> = {}
  const obsGroups: Record<string, NonNullable<ObservationLayer['groups']>[string]> = {}
  const drawingNodes: Record<
    string,
    NonNullable<NonNullable<SourceNetwork['drawing']>['nodes']>[string]
  > = {}

  let name: string | undefined
  let description: string | undefined

  for (const entry of ordered) {
    const net = entry.source.network
    if (!name && net.name) name = net.name
    if (!description && net.description) description = net.description

    for (const node of net.nodes) {
      const prev = nodesById.get(node.id)
      nodesById.set(node.id, prev ? mergeNode(prev, node) : node)
    }
    for (const group of net.groups ?? []) {
      if (!groupsById.has(group.id)) groupsById.set(group.id, group)
    }
    for (const link of net.links) {
      if (link.id) {
        if (seenLinkIds.has(link.id)) continue
        seenLinkIds.add(link.id)
      }
      links.push(link)
    }
    if (net.segments) segments.push(...net.segments)
    if (net.routingDomains) routingDomains.push(...net.routingDomains)
    if (net.connections) connections.push(...net.connections)
    if (net.redundancy) redundancy.push(...net.redundancy)
    if (net.terminations) terminations.push(...net.terminations)

    for (const [id, obs] of Object.entries(entry.source.observation?.nodes ?? {})) {
      const prev = obsNodes[id]
      obsNodes[id] = prev ? mergeNodeObservation(prev, obs) : obs
    }
    for (const [id, obs] of Object.entries(entry.source.observation?.links ?? {})) {
      if (!obsLinks[id]) obsLinks[id] = obs
    }
    for (const [id, obs] of Object.entries(entry.source.observation?.groups ?? {})) {
      if (!obsGroups[id]) obsGroups[id] = obs
    }
    for (const [id, draw] of Object.entries(entry.source.drawing?.nodes ?? {})) {
      if (!drawingNodes[id]) drawingNodes[id] = draw
    }
  }

  const observation: ObservationLayer = {
    ...(Object.keys(obsNodes).length > 0 && { nodes: obsNodes }),
    ...(Object.keys(obsLinks).length > 0 && { links: obsLinks }),
    ...(Object.keys(obsGroups).length > 0 && { groups: obsGroups }),
  }

  const source: SourceNetwork = {
    network: {
      ...(name && { name }),
      ...(description && { description }),
      nodes: [...nodesById.values()],
      links,
      ...(groupsById.size > 0 && { groups: [...groupsById.values()] }),
      ...(segments.length > 0 && { segments }),
      ...(routingDomains.length > 0 && { routingDomains }),
      ...(connections.length > 0 && { connections }),
      ...(redundancy.length > 0 && { redundancy }),
      ...(terminations.length > 0 && { terminations }),
    },
    ...(Object.keys(observation).length > 0 && { observation }),
    ...(Object.keys(drawingNodes).length > 0 && { drawing: { nodes: drawingNodes } }),
  }

  return { source, origin }
}
