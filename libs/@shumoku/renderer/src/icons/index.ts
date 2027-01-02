// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only
// For commercial licensing, contact: contact@shumoku.dev

export {
  getDeviceIcon,
  type IconEntry,
  iconSets,
  type IconThemeVariant,
} from './generated-icons.js'
export { classifyIcon, type ResolvedIcon, resolveIcon } from './resolve.js'
export { sanitizeIconSvg, sanitizeIconSvgWith } from './sanitize.js'
