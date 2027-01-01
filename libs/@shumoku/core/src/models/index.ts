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
export * from './network-document.js'
export {
  currentDrawing,
  type DrawingLayer,
  type NetworkModel,
  type ObservationLayer,
  type ObservedModel,
  ROOT_FRAME,
  type SourceNetwork,
} from './network-model.js'
export * from './network-model-edit.js'
export { fromNetworkGraph, rateFromBps } from './network-model-from-graph.js'
export { deviceTypeOf, sourceToGraph, toNetworkGraph } from './network-model-graph.js'
export { readNetworkModel, writeNetworkModel } from './network-yaml.js'
export * from './port-compatibility.js'
export * from './standards.js'
export {
  type AccessAttachment,
  asEntityId,
  type Attachment,
  attachmentKey,
  type AttachmentMeta,
  type Bounds,
  type CableConnector,
  type CableGrade,
  type CableMedium,
  type CanvasSettings,
  type ComputeSpec,
  DeviceType,
  type DiagramAnnotation,
  type Direction,
  type DiscoveryMode,
  type EntityId,
  type EthernetStandard,
  type FiberMode,
  getNodeId,
  type GraphSettings,
  type HardwareSpec,
  type IconDimensions,
  type Identity,
  type LegendSettings,
  type Link,
  type LinkBandwidth,
  type LinkBandwidthLabel,
  type LinkCable,
  type LinkDrawing,
  type LinkEndpoint,
  type LinkMediumKind,
  type LinkModule,
  type LinkObservation,
  type LinkPlug,
  type LinkType,
  type MembershipCriterion,
  type MetricsBindingAttachment,
  type NetworkGraph,
  type NetworkGraphDrawing,
  type Node,
  type NodeExclusion,
  type NodeObservation,
  type NodePort,
  type NodeSpec,
  PAPER_SIZES,
  type PaperOrientation,
  type PaperSize,
  paperSizeToPixels,
  type PolicyAttachment,
  type PortConnector,
  type PortObservation,
  type PortRole,
  type Position,
  type Provenance,
  type RegionIdentity,
  type ScopeFilter,
  type ServiceSpec,
  type Size,
  type SpecBase,
  specDeviceType,
  type Subgraph,
  type SubgraphDrawing,
  type SubgraphObservation,
  type SubgraphStyle,
  type Termination,
  type ThemeType,
} from './types.js'
