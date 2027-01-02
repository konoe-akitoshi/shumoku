// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only
// For commercial licensing, contact: contact@shumoku.dev

/**
 * Theme system exports
 */

export { darkTheme } from './dark.js'
export {
  GROUP_EDGE_DISTINCT,
  GROUP_FILL_DISTINCT,
  type GroupTone,
  groupColors,
  groupDistance,
  groupHueCapacity,
  groupHueOf,
  groupHues,
  type SurfaceColors,
} from './group-tone.js'
export { lightTheme } from './light.js'
export {
  colorDistance,
  contrastRatio,
  fittingLineTone,
  hueOf,
  LINE_DISTINCT,
  type LineTone,
  lineColorCapacity,
  lineColors,
  NON_TEXT_CONTRAST,
  OK_JND,
  oklchToHex,
  toneFits,
} from './tone.js'
export {
  type DeepPartial,
  type ShadowDefinition,
  type Theme,
  type ThemeAnimations,
  type ThemeColors,
  type ThemeDimensions,
  type ThemeOptions,
  type ThemeShadows,
  type ThemeTypography,
} from './types.js'
export { applyThemeToCSS, createTheme, getThemeFromCSS, mergeTheme } from './utils.js'

import { darkTheme } from './dark.js'
import { lightTheme } from './light.js'

// Default themes map
export const themes = {
  light: lightTheme,
  dark: darkTheme,
} as const

export type ThemeName = keyof typeof themes
