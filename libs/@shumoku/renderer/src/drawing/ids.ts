// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only
// For commercial licensing, contact: contact@shumoku.dev

/** A card's id; a bus is its segment's id, a cloud its routing domain's, a unit `unit:<id>`. */
export type ItemId = string
/** A group's id; the root, which holds the whole drawing, is the empty string. */
export type FrameId = string

export const ROOT: FrameId = ''
