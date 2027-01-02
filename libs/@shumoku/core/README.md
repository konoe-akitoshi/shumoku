# @shumoku/core

Core data-model and YAML schema library for [Shumoku](https://github.com/konoe-akitoshi/shumoku) network topology visualization.

It is **render-agnostic, DOM-free, and browser-safe** (only `js-yaml` as a runtime dependency): it defines the YAML input shape, parses/serializes `NetworkModel`, and projects models to `NetworkGraph`. The drawing/layout engine, themes, icons, and SVG/HTML/Svelte rendering live in [`@shumoku/renderer`](../renderer); plugin contracts, pure plugin-kit helpers, and observation models live in [`@shumoku/plugin-sdk`](../plugin-sdk); multi-source observation merging lives in `apps/server/api/src/observation/`.

## Install

This package is private to the workspace and is not published to npm. `@shumoku/renderer` carries it and exports what a user needs (`readNetworkModel`, `writeNetworkModel`, themes, model types); `@shumoku/cli` bundles it.

## Quick start

```typescript
import { readNetworkModel } from '@shumoku/core'
import { drawNetworkScene } from '@shumoku/renderer/static'

// 1. Read the YAML into a NetworkModel
const model = readNetworkModel(`
name: Edge
nodes:
  - { id: rt-01, type: router, product: Yamaha }
  - { id: sw-01, type: l3-switch }
links:
  - endpoints: [{ node: rt-01, port: lan1 }, { node: sw-01, port: ge-0/0/0 }]
    speed: 10G
`)

// 2. Draw it with @shumoku/renderer: boxes, groups, wires and ports with their coordinates
const scene = drawNetworkScene(model)
console.log(scene.nodes.length, 'nodes drawn')
```

`readNetworkModel()` keeps the YAML as written in `model.config`; optional `drawing` intent (icons, captions, `order`) sits beside it keyed by id. `toNetworkGraph()` builds the display graph the drawing reads its nodes and links from, and `writeNetworkModel()` writes a model back as YAML.

## What's inside

| Area | Key exports |
|------|-------------|
| **Input** | `inputModel` — the YAML's shape as TS types (`Network`, `Node`, `Link`, `Segment`, …); `checkNetwork()`, `NetworkInputError` |
| **Models** | `NetworkModel`, `DrawingLayer`, `readNetworkModel()`, `writeNetworkModel()`, `toNetworkGraph()`, `fromNetworkGraph()`, `linkSpeedBps()`, `rateFromBps()`, `STANDARD_SPECS`, `getStandardSpec()`; the display graph `NetworkGraph`, `Node`, `Link`, `Subgraph`, `NodePort`, `GraphSettings` |
| **Fixtures** (`@shumoku/core/fixtures`) | `sampleNetworkModel()` / `sampleNetworkYaml` — demo network for workspace tests and development (excluded from `@shumoku/renderer`'s published `pack/`) |

## Subpath exports

```typescript
import { Node, Link, readNetworkModel, toNetworkGraph } from '@shumoku/core/models'
import { sampleNetworkModel, sampleNetworkYaml } from '@shumoku/core/fixtures'
```

## License

AGPL-3.0-only. For commercial licensing, contact contact@shumoku.dev.
