// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only
// For commercial licensing, contact: contact@shumoku.dev

/**
 * @shumoku/plugin-sdk — Browser- and Node-safe SDK for data source plugins.
 *
 * Exports plugin capability types, pure plugin-kit helpers (severity,
 * alertmanager, flatten, stamp, validate, secrets, request cache, contracts),
 * and device/port identity helpers.
 *
 * Node-only HTTP/pagination helpers live under `@shumoku/plugin-sdk/http`.
 */

export * from './identity.js'
export * from './observation-types.js'
export * from './plugin-kit/index.js'
export * from './plugin-types.js'
