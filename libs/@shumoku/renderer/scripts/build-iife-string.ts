// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only
// For commercial licensing, contact: contact@shumoku.dev

/**
 * Build IIFE string export for embedding in HTML
 */

import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const html = join(import.meta.dirname, '..', 'dist', 'html')
const iifePath = join(html, 'shumoku-interactive.iife.js')
const outputPath = join(html, 'iife-string.js')
const dtsPath = join(html, 'iife-string.d.ts')

const iifeContent = readFileSync(iifePath, 'utf-8')

// Export as ES module
const output = `// Auto-generated - do not edit
export const INTERACTIVE_IIFE = ${JSON.stringify(iifeContent)};
`

// Type declaration
const dts = `// Auto-generated - do not edit
export declare const INTERACTIVE_IIFE: string;
`

writeFileSync(outputPath, output)
writeFileSync(dtsPath, dts)
console.log('IIFE string written to dist/html/iife-string.js')
