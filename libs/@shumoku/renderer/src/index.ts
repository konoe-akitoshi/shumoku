// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only
// For commercial licensing, contact: contact@shumoku.dev

export * from './diagram-presentation.js'
export { type DrawOptions, drawNetworkScene, layoutNetwork } from './draw.js'
export * from './icons/index.js'
export * from './model.js'
export * from './themes/index.js'
// The kit: draws a drawing scene (`drawNetwork` in core makes one) as SVG, the same component
// for the interactive viewer and, rendered on the server, for `@shumoku/renderer/static`.
export {
  type Base,
  type Box,
  createKit,
  Diagram,
  drawingMetrics,
  type Kit,
  type Point,
  type Scene,
  type Side,
  type Size,
  type TextMetrics,
} from './kit/index.js'
// Camera (pan/zoom) — opt-in for host apps
export {
  attachCamera,
  type Camera,
  type CameraOptions,
  type Motion,
  type MotionHandle,
  type WheelBehavior,
  type WheelChoice,
} from './lib/index.js'
// Utilities for consuming apps
export type {
  LinkOverlayContext,
  LinkOverlaySnippet,
  NodeOverlayContext,
  NodeOverlaySnippet,
  PortOverlayContext,
  PortOverlaySnippet,
  RendererOverlaySnippets,
  ScenePort,
  SubgraphOverlayContext,
  SubgraphOverlaySnippet,
} from './lib/index.js'
// Browser {@html} icon sanitization (defense-in-depth)
export { sanitizeInlineIcon } from './sanitize-icon.js'
// SpaceMouse (WebHID) as a camera input, for every diagram on the page
export {
  attachSpaceMouse,
  connectSpaceMouse,
  onSpaceMouseChange,
  spaceMouseConnected,
  spaceMouseOffer,
} from './lib/index.js'
export {
  offsetPolyline,
  polylineOffsetPath,
  screenToSvg,
  screenToWorld,
  svgPointToContainer,
  svgRectToContainer,
  svgToScreen,
} from './lib/index.js'
