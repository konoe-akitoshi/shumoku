// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only

import type { Link, NetworkGraph, Node, Termination } from '@shumoku/core'
import type { WireBend } from '../types'

/** A node as older graphs held it: possibly a cabling waypoint, possibly with a position. */
export type LegacyNode = Node & {
  termination?: { role: 'outlet' | 'eps' | 'panel' | 'bend' }
  position?: { x: number; y: number }
  /** A free bag older graphs kept on a node; its display scale is the only thing read. */
  metadata?: Record<string, unknown>
}
/** A link as older graphs held it: with its bends on itself, and a free metadata bag. */
export type LegacyLink = Link & { bends?: WireBend[]; metadata?: Record<string, unknown> }
/** A termination as older graphs held it: with its own position and a free metadata bag. */
export type LegacyTermination = Termination & {
  position?: { x: number; y: number }
  metadata?: Record<string, unknown>
}
/** A graph as older stores held it. */
export type LegacyGraph = Omit<NetworkGraph, 'nodes' | 'links' | 'terminations'> & {
  nodes: LegacyNode[]
  links: LegacyLink[]
  terminations?: LegacyTermination[]
}
