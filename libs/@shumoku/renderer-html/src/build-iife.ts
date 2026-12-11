// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only
// For commercial licensing, contact: contact@shumoku.dev

/**
 * Build IIFE bundle for standalone usage
 */

import { join } from 'node:path'
import { build } from 'rolldown'

// Rolldown prints the errors and rejects when the build fails.
await build({
  input: join(import.meta.dirname, 'html', 'iife-entry.ts'),
  platform: 'browser',
  output: {
    file: join(import.meta.dirname, '..', 'dist', 'shumoku-interactive.iife.js'),
    format: 'iife',
    minify: true,
  },
})

console.log('IIFE bundle written to dist/shumoku-interactive.iife.js')
