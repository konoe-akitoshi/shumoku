// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only
// For commercial licensing, contact: contact@shumoku.dev

/**
 * Shumoku Data Models
 * Network diagram support with Mermaid-like syntax
 */

// ============================================
// Icon Dimensions
// ============================================

/** Icon dimensions for aspect ratio calculation */
export interface IconDimensions {
  width: number
  height: number
}

// ============================================
// Node Types
// ============================================

// ============================================
// Physical / logical node ports
// ============================================

export type PortRole = 'downlink' | 'uplink' | 'wan' | 'lan' | 'management' | 'power' | 'console'

export type PortConnector = 'rj45' | 'sfp' | 'sfp+' | 'sfp28' | 'qsfp+' | 'qsfp28' | (string & {})

export type LinkMediumKind = 'twisted-pair' | 'fiber' | 'dac' | 'aoc' | (string & {})

export type FiberMode = 'singlemode' | 'multimode' | (string & {})

/**
 * Installed cable grade. Twisted-pair gets cat5e/6/6a/7/8; multi-mode
 * fiber gets OM3/4/5; single-mode gets OS1/2; DAC and AOC are passive
 * cable assemblies that don't have a separate grade axis but get their
 * own values so the field is one source of truth.
 */
export type CableGrade =
  | 'cat5e'
  | 'cat6'
  | 'cat6a'
  | 'cat7'
  | 'cat8'
  | 'om3'
  | 'om4'
  | 'om5'
  | 'os1'
  | 'os2'
  | 'dac'
  | 'aoc'

/**
 * Cable medium kind, split to distinguish multi-mode and single-mode
 * fiber (they have different reach characteristics and connector
 * conventions). Stored explicitly on `LinkCable.medium` so the user
 * can declare "fiber multi-mode" before picking a specific OM grade.
 */
export type CableMedium = 'twisted-pair' | 'fiber-mm' | 'fiber-sm' | 'dac' | 'aoc'

/**
 * Cable-end connector (the physical thing at the cable's tip), e.g.
 * "lc" / "sc" / "mpo" for fiber, "rj45" for twisted-pair.
 *
 * Not stored on `LinkCable` directly — it's derived from
 * `module.standard` via `STANDARD_SPECS[std].cableConnector`. Kept as a
 * type for derivation helpers and display logic.
 */
export type CableConnector = 'rj45' | 'lc' | 'sc' | 'mpo' | (string & {})

/**
 * A node-side receptacle (cage). Ports belong to a Node and define the
 * physical slot a cable plug can be inserted into. The cage type
 * (e.g. "sfp+") describes what kind of plug is accepted; the actual
 * plug carrying the connection is owned by the Link endpoint.
 *
 * Detailed PoE info (class, budget, per-port wattage, PSE/PD role)
 * lives on the catalog's `PowerProperties.poe_in` / `poe_out`, not
 * here — `NodePort.poe` is just the per-port capability flag derived
 * from the catalog's `PortGroup.poe`.
 */
/**
 * A port as drawn: its name and what is known of the receptacle (the configuration's `Port`).
 * A port's id is its name, which a link end writes.
 */
export interface NodePort {
  /** The port's name, as the device calls it and a link end writes it. */
  id: string
  /** Display/canonical port label, e.g. "Gi1/0/1", "ge-0/0/0", "wan". May be empty. */
  label: string
  /** Physical faceplate marking, e.g. "1". Defaults to `label`. */
  faceplateLabel?: string
  /** Full OS/API interface name, e.g. "GigabitEthernet1/0/1". */
  interfaceName?: string
  /** Alternative names accepted for matching/search. */
  aliases?: string[]
  role?: PortRole | (string & {})
  /** Cage's nominal max speed label, e.g. "1g", "10g". */
  speed?: string
  /**
   * Physical receptacles available on this port. Length 1 = single
   * connector. Length ≥ 2 = combo (e.g. shared RJ45 + SFP slot, only
   * one in use at a time). Empty array = unknown / permissive.
   */
  connectors: PortConnector[]
  /** Whether this port can source PoE (RJ45 only). Capability flag only —
   * detailed class / wattage / role lives on the device's catalog
   * `PowerProperties` (poe_in / poe_out). */
  poe?: boolean
  source?: 'catalog' | 'custom'
  /** The port's hardware address (the configuration's `Port.mac`). */
  mac?: string
  notes?: string
}

/**
 * Bandwidth label/value used by plugin configs and metric overrides.
 * Distinct from `Link.standard` — this is just a parseable bandwidth
 * string ("10G", "2.5Gbps") or raw bps number, suitable wherever a
 * single capacity number is expected (e.g. plugin overrides, runtime
 * metrics). Use `resolveBandwidthBps` to convert to bits/sec.
 */
export type LinkBandwidthLabel =
  | '10M'
  | '100M'
  | '1G'
  | '2.5G'
  | '5G'
  | '10G'
  | '25G'
  | '40G'
  | '50G'
  | '100G'
  | '200G'
  | '400G'

export type LinkBandwidth = number | LinkBandwidthLabel | (string & {})

/**
 * IEEE 802.3 / industry standard identifying the link spec. Picking one
 * cascades down to speed, required cage, cable medium, and reach via the
 * `STANDARD_SPECS` registry — see `core/models/standards.ts`. Unknown /
 * vendor-proprietary values are accepted as plain strings; the registry
 * lookup just returns undefined and downstream code falls back to neutral
 * defaults.
 */
export type EthernetStandard =
  // Twisted-pair (RJ45 cage)
  | '10BASE-T'
  | '100BASE-TX'
  | '1000BASE-T'
  | '2.5GBASE-T'
  | '5GBASE-T'
  | '10GBASE-T'
  // Fiber multi-mode (short reach, OM3/OM4)
  | '1000BASE-SX'
  | '10GBASE-SR'
  | '25GBASE-SR'
  | '40GBASE-SR4'
  | '100GBASE-SR4'
  // Fiber single-mode (long reach)
  | '1000BASE-LX'
  | '10GBASE-LR'
  | '25GBASE-LR'
  | '40GBASE-LR4'
  | '100GBASE-LR4'
  // Direct attach copper (passive twinax cable assemblies)
  | '10GBASE-CR'
  | '25GBASE-CR'
  | '40GBASE-CR4'
  | '100GBASE-CR4'
  // Active optical cable assemblies (SFP/QSFP cage, integrated optics)
  | '10G-AOC'
  | '25G-AOC'
  | '40G-AOC'
  | '100G-AOC'
  | (string & {})

// ============================================
// Node Spec — discriminated union by `kind`
// ============================================

/**
 * Shared fields across all spec kinds.
 */
export interface SpecBase {
  /**
   * Icon to render for this node — either inline SVG content
   * (`<path .../>` or `<svg ...>...</svg>`) or a URL. Producers
   * (editor / catalog import) snapshot this from `Product.icon`;
   * renderers fall back to a generic device-type icon when empty.
   */
  icon?: string
  /** Vendor name (e.g., 'aws', 'cisco', 'juniper'). Display metadata only. */
  vendor?: string
}

/** Physical device (switch, router, AP, server, etc.) */
export interface HardwareSpec extends SpecBase {
  kind: 'hardware'
  /** Device type (for default styling/icons) */
  type?: DeviceType
  /** Model name (e.g., 'catalyst-9300', 'rtx3510') */
  model?: string
}

/** Virtual machine — on-prem or cloud-based (EC2, ESXi VM, etc.) */
export interface ComputeSpec extends SpecBase {
  kind: 'compute'
  /** Device type (for default styling/icons) */
  type?: DeviceType
  /** Platform identifier (e.g., 'ec2', 'esxi', 'proxmox') */
  platform?: string
}

/** Managed / cloud service (Lambda, S3, CloudFront, etc.) */
export interface ServiceSpec extends SpecBase {
  kind: 'service'
  /** Service name within the vendor (e.g., 'lambda', 's3', 'rds') */
  service: string
  /** Resource type within the service (e.g., 'function', 'bucket') */
  resource?: string
}

/**
 * Node specification — describes *what* the element represents.
 * Discriminated by `kind` so each variant carries only relevant fields.
 */
export type NodeSpec = HardwareSpec | ComputeSpec | ServiceSpec

/** Extract DeviceType from a spec (hardware and compute only). */
export function specDeviceType(spec: NodeSpec | undefined): DeviceType | undefined {
  if (!spec || spec.kind === 'service') return undefined
  return spec.type
}

// ============================================
// Layers
// ============================================
//
// The configuration is the input (see ../input/model.ts), as the YAML writes it: the network, its
// ports, plugs, cables and terminations, and the attributes a device is recognized by (address,
// chassis id, sysName, hardware addresses). The drawing layer (looks and order) rides on it, keyed
// by its ids (see NetworkModel). `Node`, `Link`, `Subgraph` and `NetworkGraph` are the graph drawn
// from these: configuration and drawing joined.

export interface Node {
  id: string

  /**
   * The product in the project's own library that this node is (the configuration's
   * `productId`). `spec` is what the node is; this is which library entry it is bound to.
   */
  productId?: string

  /**
   * Display label - can be single line or multiple lines
   * A line containing <b> or <strong> is drawn bold. Those tags and <br/> are removed
   * from the drawn text; any other markup is drawn as written.
   */
  label: string | string[]

  /**
   * Parent subgraph ID
   */
  parent?: string

  /**
   * What this node represents (hardware, compute, or service)
   */
  spec?: NodeSpec

  /**
   * Concrete ports owned by this node. Catalog-backed nodes snapshot
   * their port list here so saved diagrams do not change when catalog
   * definitions are updated later.
   */
  ports?: NodePort[]

  /**
   * The drawn node it runs on, such as a VM's hypervisor. Hosting is not a link: no line or
   * port is drawn for it, and layout keeps the node beside its host.
   */
  host?: string

  /**
   * Facts from the configuration, for display: `toNetworkGraph` builds them, and they are not
   * split back into the configuration, which keeps the facts themselves.
   */
  annotations?: DiagramAnnotation[]
}

// ============================================
// Link Types
// ============================================

export type LinkType =
  | 'dashed' // Dashed line (a virtual link)
  | 'dotted' // Dotted line (a link assumed rather than confirmed)

/**
 * Module / transceiver attached to one end of a link. Each endpoint owns
 * its own module instance — the cable runs between two modules. For
 * RJ45 ports the module is the port's built-in PHY (no swappable
 * transceiver), but the standard it speaks still belongs here.
 */
export interface LinkModule {
  /**
   * IEEE / industry standard the module implements. Picking this pins
   * the cage form factor and cable medium kind via the `STANDARD_SPECS`
   * registry.
   */
  standard: EthernetStandard
  /** Vendor SKU for inventory, e.g. "SFP-10G-SR-S". Optional. */
  sku?: string
  /** Project-local product definition assigned to this endpoint module. */
  productId?: string
}

/**
 * The cable-side plug at one end of a link — what's mechanically
 * inserted into a port's cage. `cage` is the form factor (RJ45 / SFP+
 * / etc.) and is the structural anchor; **optional** because it's
 * derivable from `port.cage` (when set) or `module.standard` (via
 * `STANDARD_SPECS[std].cage`). Store explicit `cage` only when neither
 * source has it (e.g. user picked a plug form factor before picking a
 * module, on a port without catalog cage info). `module` is the
 * transceiver inside the plug for pluggable form factors (SFP /
 * SFP+ / SFP28 / QSFP+ / QSFP28); RJ45 direct, DAC, and AOC have no
 * separate module so it stays undefined.
 *
 * Invariants (validator-enforced):
 * - If both `cage` and `module.standard` are set, `module`'s required
 *   cage must equal `plug.cage`.
 * - `plug.cage` must be present in `port.connectors` (when both known).
 */
export interface LinkPlug {
  /** Form factor the plug presents. Optional when derivable. */
  cage?: PortConnector
  /** Transceiver inside the plug. Absent for RJ45 direct / DAC / AOC. */
  module?: LinkModule
}

/**
 * Link endpoint. Conceptually a cable end plugged into a port on a node.
 * The endpoint references its node and port by id and owns its per-end
 * `plug` — symmetric links share the same plug shape on both ends;
 * asymmetric ones (BiDi pairs, BiDi-pair etc.) carry different plug
 * configs per end.
 */
export interface LinkEndpoint {
  node: string
  /** NodePort.id on the endpoint node — must reference an existing port. */
  port: string
  /** Cable-side plug at this end (form factor + optional module). */
  plug?: LinkPlug
  ip?: string // e.g., "10.57.0.1/30"
}

/**
 * Physical cable details that aren't fully implied by the link's standard.
 * `medium` is the cable kind (twisted-pair / fiber-mm / fiber-sm / dac /
 * aoc), stored explicitly so the user can declare "this is fiber" before
 * picking a specific OM grade. `category` is the installed grade within
 * that medium. `length_m` is informational (reach validation). The
 * cable-end connector is *not* stored — derived from `module.standard`
 * via `STANDARD_SPECS[std].cableConnector` to keep the model normalized.
 *
 * Invariant (validator-enforced): when both `medium` and `category` are
 * set, the category's medium must agree with `medium`.
 */
export interface LinkCable {
  /** Cable medium kind. Optional when not yet decided / not relevant. */
  medium?: CableMedium
  /** Installed cable grade within the medium. */
  category?: CableGrade
  /** Run length in meters. Used for reach warnings. */
  length_m?: number
  /** Project-local product definition assigned to this cable run. */
  productId?: string
}

/** Presentation layer of a link: how it is drawn. */
export interface LinkDrawing {
  /**
   * Link label - can be multiple lines (displayed at center)
   */
  label?: string | string[]

  /**
   * Link type
   */
  type?: LinkType
}

/**
 * A fact drawn with a node or link. Its kind decides where it goes: `identity` in the subtitle
 * (a link's first caption line), `relation`, `address` and `note` (text the author wrote) in the
 * rows (a link's caption), `status` and `badge` as marks. A `detail` is supplementary and only
 * in the title, as is the full text of anything shortened.
 */
export interface DiagramAnnotation {
  kind: 'identity' | 'address' | 'relation' | 'note' | 'detail' | 'status' | 'badge'
  label: string
  value: string
  /**
   * What the fact is about, where a drawing may say it another way: `hosting` (where a node runs)
   * is left off a card drawn inside its host's box or its cluster's frame.
   */
  about?: 'hosting'
}

export interface Link extends LinkDrawing {
  id?: string

  /**
   * The terminations the cable physically passes between `from` and `to`, in order (wall outlet,
   * riser, patch panel), by id; the configuration's `via`. Scene-derived length sums the run
   * per segment and the BOM breaks it into structured and patch cables. The network drawing
   * ignores it.
   */
  via?: string[]

  /**
   * Facts from the configuration, for display: `toNetworkGraph` builds them, and they are not
   * split back into the configuration, which keeps the facts themselves.
   */
  annotations?: DiagramAnnotation[]

  /**
   * Source endpoint. Always a structured LinkEndpoint at runtime —
   * the parser normalizes any YAML shorthand.
   */
  from: LinkEndpoint

  /**
   * Target endpoint. Always a structured LinkEndpoint at runtime —
   * the parser normalizes any YAML shorthand.
   */
  to: LinkEndpoint

  /**
   * Cable details that don't follow from the standard. Optional — the
   * standard's defaults are sufficient for most diagrams.
   */
  cable?: LinkCable

  /**
   * The link's nominal speed in bits/sec, for a link that no module standard
   * describes (when the ends' standards name a speed, that is the speed and
   * this is left unset). What the link is rated for, never its current
   * traffic: the drawing derives the line's width from it.
   */
  speedBps?: number

  /**
   * Redundancy/clustering type - nodes connected with this will be placed on the same layer
   * ha: High Availability (VRRP, HSRP, GLBP, keepalive)
   * vc: Virtual Chassis (Juniper)
   * vss: Virtual Switching System (Cisco)
   * vpc: Virtual Port Channel (Cisco Nexus)
   * mlag: Multi-Chassis Link Aggregation
   * stack: Stacking
   */
  redundancy?: 'ha' | 'vc' | 'vss' | 'vpc' | 'mlag' | 'stack'

  /**
   * VLANs carried on this link
   * Single VLAN for access ports, multiple for trunk ports
   */
  vlan?: number[]
}

/**
 * Helper to get node ID from endpoint. Kept as a tiny accessor so callers
 * read intent ("the link's source node") rather than reaching into shape.
 */
export function getNodeId(endpoint: LinkEndpoint): string {
  return endpoint.node
}

// ============================================
// Subgraph Types
// ============================================

/**
 * What a drawing may say about one group. How a group looks (its surface, edge and heading) is
 * not said here: the drawing decides it from the group's depth, and the theme gives the colours.
 */
export interface SubgraphStyle {
  /** Padding inside this subgraph (like CSS padding) */
  padding?: number
}

/** Presentation layer of a subgraph: how it is drawn. */
export interface SubgraphDrawing {
  /**
   * Custom style
   */
  style?: SubgraphStyle
}

export interface Subgraph extends SubgraphDrawing {
  id: string

  /**
   * Display label
   */
  label: string

  /**
   * Child subgraph IDs
   */
  children?: string[]

  /**
   * Parent subgraph ID (for nested subgraphs)
   */
  parent?: string

  /**
   * What this subgraph represents (hardware, compute, or service)
   */
  spec?: NodeSpec
}

// ============================================
// Graph Types
// ============================================

/**
 * Theme type for diagram appearance
 */
export type ThemeType = 'light' | 'dark'

export interface LegendSettings {
  /**
   * Show legend in the diagram
   */
  enabled?: boolean

  /**
   * Legend position
   */
  position?: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'

  /**
   * Show device type icons
   */
  showDeviceTypes?: boolean

  /**
   * Show bandwidth indicators
   */
  showBandwidth?: boolean

  /**
   * Show cable/link types
   */
  showCableTypes?: boolean

  /**
   * Show VLAN colors
   */
  showVlans?: boolean
}

export interface GraphSettings {
  /**
   * Default layout direction.
   * Not read by the drawing engine (`drawNetwork`); the drawing decides directions itself.
   */
  direction?: Direction

  /**
   * Theme for diagram appearance (light or dark)
   */
  theme?: ThemeType

  /**
   * Node spacing.
   * Not read by the drawing engine (`drawNetwork`); spacing follows the kit's metrics.
   */
  nodeSpacing?: number

  /**
   * Rank spacing (between layers).
   * Not read by the drawing engine (`drawNetwork`); spacing follows the kit's metrics.
   */
  rankSpacing?: number

  /**
   * Subgraph padding.
   * Not read by the drawing engine (`drawNetwork`); padding follows the kit's metrics.
   */
  subgraphPadding?: number

  /**
   * Legend configuration.
   * Not read by the drawing engine (`drawNetwork`) or the kit's renderers.
   */
  legend?: boolean | LegendSettings

  /**
   * Hide every node that has no links (degree 0) in the RESOLVED graph.
   * A project-level display preference: evaluated after resolve() has folded
   * every source, so a node linked by any source is kept. There is no exemption:
   * a node placed by hand is hidden like any other. Only the Server applies it
   * (`apps/server/api/src/services/display-filter.ts`); `drawNetwork`, the CLI and the renderers ignore it.
   */
  hideDisconnected?: boolean

  /**
   * Where the network meets what lies beyond it (ids of nodes, segments or routing domains),
   * which the drawing's direction is measured from. The drawing (`boundaryOf`) takes, in this
   * order, and an earlier step wins: (1) this setting; (2) the `internet`, `external` or `cloud`
   * nodes and the routing domains that links reach; (3) for each part the cables join that
   * neither reaches, one guessed top (the first device tier present, else the node ending the
   * fastest cable, else any node; of those the most central, then the one with the most links),
   * also when other parts have a boundary; a lone node gets nothing. A choice of how to draw,
   * not a fact of the configuration, so it lives in the drawing layer only.
   */
  boundary?: string[]
}

/**
 * A passive point a cable runs through: a wall outlet, a riser (EPS) or a patch panel; the
 * configuration's `Termination`, as drawn. Unlike a `Node` it carries no ports and no logical
 * role. It lives in `NetworkGraph.terminations`, apart from `nodes`, so the logical topology
 * (JSON export, the network drawing, the BOM's equipment) does not see it as a device;
 * `Link.via` names it by id. Where it sits on a floor plan is the Editor's scene data.
 */
export interface Termination {
  id: string
  /** Display label. User can edit. */
  label: string
  /** Termination kind — drives the rendered glyph. */
  role: 'eps' | 'outlet' | 'panel'
  /**
   * Set on an outlet a routing dialog made for one link's run through one riser, as
   * `<linkId>:<epsId>`, so unrouting the run finds and removes the outlet again.
   */
  autoFor?: string
}

/** Presentation layer of a graph: how the whole is drawn. */
export interface NetworkGraphDrawing {
  /**
   * Global settings
   */
  settings?: GraphSettings
}

export interface NetworkGraph extends NetworkGraphDrawing {
  version: string
  name?: string
  description?: string

  /**
   * The passive points cables run through, referenced by `Link.via`; the configuration's
   * `terminations`. Each has a stable id so several wires can pass the same riser or panel.
   */
  terminations?: Termination[]

  /**
   * All nodes (flat list). Only logical entities — devices, compute,
   * services. Physical cabling waypoints live in `NetworkGraph.terminations`.
   */
  nodes: Node[]

  /**
   * All links
   */
  links: Link[]

  /**
   * Subgraph definitions
   */
  subgraphs?: Subgraph[]
}

// ============================================
// Device Types (for default styling)
// ============================================

export enum DeviceType {
  Router = 'router',
  L3Switch = 'l3-switch',
  L2Switch = 'l2-switch',
  Firewall = 'firewall',
  LoadBalancer = 'load-balancer',
  Server = 'server',
  AccessPoint = 'access-point',
  CPE = 'cpe',
  ConsoleServer = 'console-server',
  Cloud = 'cloud',
  Internet = 'internet',
  VPN = 'vpn',
  Database = 'database',
  /**
   * Layer-2 broadcast domain / subnet. Used by discovery plugins that
   * can see a set of devices on the same IP subnet but can 't see the
   * physical L2 switch in the middle. Modeled as a virtual transit
   * node so each device 's link to "the segment" stays a clean 1-port
   * = 1-link relationship, instead of producing a mesh that violates
   * the editor / renderer 's "1 port owns 1 link endpoint" invariant.
   */
  Segment = 'segment',
  Generic = 'generic',
}

// ============================================
// Geometry (the Scene's and the Editor's; never kept in the network)
// ============================================

export interface Position {
  x: number
  y: number
}

export interface Size {
  width: number
  height: number
}

export interface Bounds {
  x: number
  y: number
  width: number
  height: number
}

/**
 * Layout flow direction. Not read by the drawing engine (`drawNetwork`), which decides
 * directions itself; kept for the settings that still carry it.
 *   - `TB` top→bottom (default)
 *   - `BT` bottom→top
 *   - `LR` left→right
 *   - `RL` right→left
 */
export type Direction = 'TB' | 'BT' | 'LR' | 'RL'
