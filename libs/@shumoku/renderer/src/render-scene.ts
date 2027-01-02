// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only
// For commercial licensing, contact: contact@shumoku.dev

/**
 * A scene as a standalone SVG string. It is `Diagram.svelte` rendered on the server, so the
 * static output and the interactive one are the same drawing.
 */

import { render } from 'svelte/server'
import { type Base, Diagram, type Scene, type TextMetrics } from './kit/index.js'
import type { Theme } from './themes/index.js'

interface RenderSceneOptions {
  theme?: Theme
  /** Body font size and base line width; every size follows from them. */
  base?: Partial<Base>
  text?: TextMetrics
}

export function renderScene(scene: Scene, options: RenderSceneOptions = {}): string {
  return render(Diagram, { props: { scene, ...options } }).body
}
