// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only
// For commercial licensing, contact: contact@shumoku.dev

/**
 * Static drawing for Node and Bun, which have no Svelte plugin: this file is built on its own
 * (`vite.static.config.ts`) into plain JS with the kit compiled for the server, and that is what
 * `@shumoku/renderer/static` exports. A model goes in, an SVG string comes out; the string is
 * `Diagram.svelte` rendered on the server, so it is the drawing the interactive viewer shows.
 */

import { fromNetworkGraph, type NetworkGraph, type NetworkModel } from '@shumoku/core'
import { type DrawOptions, drawNetworkScene, layoutNetwork } from './draw.js'
import type { Scene as DrawingScene } from './drawing/index.js'
import type { Base, TextMetrics } from './kit/index.js'
import { renderScene } from './render-scene.js'
import { darkTheme, lightTheme, type Theme } from './themes/index.js'

export { BRANDING_ICON_SVG, LOGO_PATHS, LOGO_VIEWBOX } from './brand.js'
export * from './diagram-presentation.js'
export { type DrawOptions, drawNetworkScene, layoutNetwork }
export { clearIconCache, DEFAULT_ICON_FETCH_TIMEOUT, fetchIconAsDataUrl } from './icon-fetch.js'
export * from './icons/index.js'
export type { InteractiveInstance, InteractiveOptions } from './interactive.js'
export * from './model.js'
export { generateThemeCSS } from './theme-css.js'
export * from './themes/index.js'

export interface NetworkSvgOptions {
  /** Defaults to the model's own (drawing settings), then light. */
  theme?: Theme
  /** Body font size and base line width; every size follows from them. */
  base?: Partial<Base>
  /** Measures text; a deterministic estimate when absent, so every machine draws the same. */
  text?: TextMetrics
}

/** A scene as a standalone SVG string. */
export function renderSceneSvg(scene: DrawingScene, options: NetworkSvgOptions = {}): string {
  return renderScene(scene, options)
}

/** A model as a standalone SVG string: `drawNetwork`, then the kit. */
export function renderNetworkSvg(model: NetworkModel, options: NetworkSvgOptions = {}): string {
  const theme =
    options.theme ?? (model.drawing?.settings?.theme === 'dark' ? darkTheme : lightTheme)
  return renderSceneSvg(drawNetworkScene(model, options), { ...options, theme })
}

/**
 * A network graph as an SVG string. The graph is split into a model and drawn by
 * `renderNetworkSvg`; a graph's theme setting is honoured unless `theme` is given.
 */
export async function renderGraphToSvg(
  graph: NetworkGraph,
  options: NetworkSvgOptions = {},
): Promise<string> {
  return renderNetworkSvg(fromNetworkGraph(graph), options)
}
