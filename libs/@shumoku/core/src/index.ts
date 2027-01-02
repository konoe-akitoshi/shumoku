// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only
// For commercial licensing, contact: contact@shumoku.dev

/**
 * @shumoku/core - Network topology visualization core library
 */

export { checkNetwork, NetworkInputError, type NetworkIssue } from './input/index.js'
// Network input: the current configuration as it is known. Its names (Node, Link, ...) overlap
// the drawing model's, so they are exported under inputModel.
export type * as inputModel from './input/model.js'
// Models
export * from './models/index.js'

// Version
export const version = '0.0.0'
