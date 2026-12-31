// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only
// For commercial licensing, contact: contact@shumoku.dev

/**
 * What a user of the renderer needs from `@shumoku/core`, which is not published: reading the
 * network YAML into the model the renderer draws, the themes, and the types of what goes in and
 * out, including what `layoutNetwork` returns. The layout functions stay inside.
 */

export {
  type Arrangement,
  darkTheme,
  type Drawing,
  type DrawingScene,
  lightTheme,
  type NetworkGraph,
  type NetworkModel,
  readNetworkModel,
  type Theme,
  type ThemeType,
  writeNetworkModel,
} from '@shumoku/core'
