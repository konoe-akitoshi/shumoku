// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only
// For commercial licensing, contact: contact@shumoku.dev

/**
 * @shumoku/plugin-sdk/http — Node-runtime HTTP client and pagination helpers
 * for data source plugins.
 *
 * Requires Node.js (uses `undici` for TLS/proxy dispatch) and must not be
 * imported from browser bundles.
 */

export * from './http-client.js'
export * from './paginate.js'
