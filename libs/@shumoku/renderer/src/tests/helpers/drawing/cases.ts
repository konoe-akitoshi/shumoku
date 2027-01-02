// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only
// For commercial licensing, contact: contact@shumoku.dev

import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { readNetworkModel } from '@shumoku/core'
import { sampleNetworkYaml } from '@shumoku/core/fixtures'
import { drawNetwork } from '../../../drawing/draw.js'
import { layoutDrawing } from '../../../drawing/layout.js'
import type { Scene } from '../../../drawing/scene.js'
import { randomYaml } from './random.js'
import { generatedYaml, networkOf, testMetrics } from './support.js'

/** @public */
export type GoldenCase = [name: string, yaml: string, boundary: string[]]

export interface GoldenSceneSummary {
  nodes: number
  groups: number
  wires: number
  bounds: Scene['bounds']
  hash: string
}

/**
 * The fixed set of networks the drawing is pinned on (the golden snapshots) and checked on in
 * other modes: name, YAML, and the boundary to name for a generated one (none: the drawing finds
 * it).
 */
const fileDir = (relative: string) => fileURLToPath(new URL(relative, import.meta.url))
const yamlsIn = (dir: string): [string, string][] =>
  readdirSync(dir)
    .filter((f) => f.endsWith('.yaml'))
    .sort()
    .map((f) => [f, readFileSync(`${dir}/${f}`, 'utf8')])

/** @public */
export const goldenCases: GoldenCase[] = [
  ['sample', sampleNetworkYaml, []],
  ...yamlsIn(fileDir('../../../../../core/examples')).map(([f, yaml]): GoldenCase => [
    `examples/${f}`,
    yaml,
    [],
  ]),
  ...yamlsIn(fileDir('../../../../../core/src/tests/fixtures/input/pass')).map(
    ([f, yaml]): GoldenCase => [`fixtures/${f}`, yaml, []],
  ),
  ...[1, 2, 3, 4, 5, 6].map((seed): GoldenCase => [`random:${seed}`, randomYaml(seed), ['top']]),
  // 120 nodes takes about 10 s on CI, past the test timeout; 60 already runs the same generator
  ...[30, 60].map((n): GoldenCase => [`generated:${n}`, generatedYaml(n), ['top']]),
]

/**
 * The scene a case draws. A written network goes through `drawNetwork`, the one entry, so the
 * boundary it finds (or guesses) is pinned too; a generated one names its boundary.
 *
 * @public
 */
export function sceneOf(yaml: string, boundary: string[]): Scene {
  if (boundary.length === 0) {
    return drawNetwork(readNetworkModel(yaml), { metrics: () => testMetrics })
  }
  const { network, structure } = networkOf(yaml, boundary)
  return layoutDrawing(network, structure, testMetrics)
}

/**
 * Deterministic short hash of a serialized scene, matching the golden snapshots.
 *
 * @public
 */
export function sceneHash(scene: Scene): string {
  return createHash('sha1').update(JSON.stringify(scene)).digest('hex').slice(0, 16)
}

/**
 * Plain summary pinned by the golden snapshot tests and stored in scene dump manifests.
 *
 * @public
 */
export function sceneSummary(scene: Scene): GoldenSceneSummary {
  return {
    nodes: scene.nodes.length,
    groups: scene.groups.length,
    wires: scene.wires.length,
    bounds: scene.bounds,
    hash: sceneHash(scene),
  }
}
