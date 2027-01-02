// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only
// For commercial licensing, contact: contact@shumoku.dev

/**
 * Theme variables for pages that embed a drawn SVG (the standalone HTML output).
 */

import { darkTheme, lightTheme } from './themes/index.js'

/**
 * Generate CSS variable definitions for a theme
 */
function generateThemeVars(theme: typeof lightTheme): string {
  const rc = theme.colors
  const defaultSurface = rc.groupSurfaces[0]
  const portFill = theme.variant === 'dark' ? '#64748b' : '#334155'
  const portStroke = theme.variant === 'dark' ? '#94a3b8' : '#0f172a'
  const portLabelBg = theme.variant === 'dark' ? '#0f172a' : '#0f172a'

  const lines = [
    `--shumoku-bg: ${rc.background};`,
    `--shumoku-surface: ${defaultSurface.fill};`,
    `--shumoku-text: ${rc.text};`,
    `--shumoku-text-secondary: ${rc.textSecondary};`,
    `--shumoku-border: ${defaultSurface.stroke};`,
    `--shumoku-node-fill: ${rc.surface};`,
    `--shumoku-node-stroke: ${rc.textSecondary};`,
    `--shumoku-link-stroke: ${rc.textSecondary};`,
    `--shumoku-subgraph-label: ${defaultSurface.text};`,
    `--shumoku-port-fill: ${portFill};`,
    `--shumoku-port-stroke: ${portStroke};`,
    `--shumoku-port-label-bg: ${portLabelBg};`,
    `--shumoku-port-label-color: #ffffff;`,
    `--shumoku-endpoint-label-bg: ${rc.background};`,
    `--shumoku-endpoint-label-stroke: ${defaultSurface.stroke};`,
    // HA / stack glasses hull: deliberately theme-invariant dark slab.
    `--shumoku-ha-hull-fill: #3c3c3c;`,
  ]

  return lines.map((l) => `  ${l}`).join('\n')
}

/** Theme variables shared by embeddable and standalone HTML consumers. */
export function generateThemeCSS(): string {
  return `
/* Shumoku Theme Variables */
:root {
${generateThemeVars(lightTheme)}
}
.dark {
${generateThemeVars(darkTheme)}
}
`
}
