// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only
// For commercial licensing, contact: contact@shumoku.dev

/**
 * Shumoku Models
 */

// Named where another directory of core imports it: import-lint opens a module to other
// directories through a named re-export, not through `export *`.
export * from './diagram-presentation.js'
export * from './link-speed.js'
export {
  currentDrawing,
  type DrawingLayer,
  type NetworkModel,
  ROOT_FRAME,
} from './network-model.js'
export { fromNetworkGraph, rateFromBps } from './network-model-from-graph.js'
export { deviceTypeOf, toNetworkGraph } from './network-model-graph.js'
export { readNetworkModel, writeNetworkModel } from './network-yaml.js'
export * from './standards.js'
export {
  type Bounds,
  type CableConnector,
  type CableGrade,
  type CableMedium,
  type ComputeSpec,
  DeviceType,
  type DiagramAnnotation,
  type Direction,
  type EthernetStandard,
  type FiberMode,
  getNodeId,
  type GraphSettings,
  type HardwareSpec,
  type IconDimensions,
  type LegendSettings,
  type Link,
  type LinkBandwidth,
  type LinkBandwidthLabel,
  type LinkCable,
  type LinkDrawing,
  type LinkEndpoint,
  type LinkMediumKind,
  type LinkModule,
  type LinkPlug,
  type LinkType,
  type NetworkGraph,
  type NetworkGraphDrawing,
  type Node,
  type NodePort,
  type NodeSpec,
  type PortConnector,
  type PortRole,
  type Position,
  type ServiceSpec,
  type Size,
  type SpecBase,
  specDeviceType,
  type Subgraph,
  type SubgraphDrawing,
  type SubgraphStyle,
  type Termination,
  type ThemeType,
} from './types.js'
