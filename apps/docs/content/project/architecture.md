---
id: project-architecture
route: developers/architecture
locale: en
title: Architecture
description: The Shumoku monorepo, data flow, and major components.
kind: reference
audience: developer
---
# Architecture

Cross-cutting overview of how the shumoku monorepo fits together.
Editor-specific data model details live in
[`apps/editor/docs/design/data-model.md`](../../../editor/docs/design/data-model.md);
link composition (port / plug / module / cable) is in
[`apps/editor/docs/design/connection-model.md`](../../../editor/docs/design/connection-model.md);
this doc focuses on the flows that span packages.

## Contents

- [Bird's-eye view](#birds-eye-view)
- [Drawing (renderer)](#drawing-renderer)
- [Editor state and edits](#editor-state-and-edits)
- [Server](#server)
- [Package boundaries](#package-boundaries)
  - [Plugin contract](#plugin-contract)
- [Camera (pan/zoom)](#camera-panzoom)
- [Known gaps](#known-gaps)

---

## Bird's-eye view

```mermaid
flowchart LR
  subgraph IN[Inputs]
    YT[YAML text]
    ZIP[.neted.zip project]
    UI[Panels and canvas edits]
    SRC[Server: resolved sources]
  end

  subgraph CORE[@shumoku/core]
    NM[NetworkModel<br/>config + drawing]
  end

  subgraph RNDR[@shumoku/renderer]
    DN[drawNetwork<br/>structure, ranks, order,<br/>routes, coordinates]
    SC[Scene<br/>boxes, wires, ports, hulls]
    KIT[kit: Diagram<br/>one SVG component]
    SR[ShumokuRenderer<br/>selection, drop, overlays]
    ST[static: renderScene]
  end

  YT -->|readNetworkModel| NM
  ZIP --> NM
  SRC -->|resolveNetwork → model + observation| NM
  UI -->|applyGraphEdits| NM
  NM --> DN --> SC
  SC --> KIT
  KIT --> SR
  KIT --> ST
```

**Reading guide:**

- The `NetworkModel` is the truth. The Scene is only its projection, made
  fresh by `drawNetwork` each time; **no position is ever stored** (the
  old engine kept `position` / `bounds` / ports / edges as state; they are
  gone).
- Everything discrete (ranks, left-right order, corridors, routes, counts)
  is decided from relations before any coordinate; coordinates are solved
  once per axis at the end (`libs/@shumoku/renderer/src/drawing/`).
- The kit (`@shumoku/renderer/src/kit`) draws a Scene. The interactive
  `ShumokuRenderer`, the server's static output (`renderScene`), the CLI,
  PNG and HTML exports all draw with that one component, so they cannot
  differ.

---

## Drawing (renderer)

```text
NetworkModel ─ layoutNetwork(model, { metrics }) ─► Drawing { scene, arrangement }
                 deriveStages(config, { boundary })     scene: boxes / groups / wires / ports / hulls
                 layoutParts(config, structure, metrics, { layers, hints: { siblings: drawing.order } })
                                                        arrangement: frames, rows, order by id

configuration → structure → relative placement (frames, rows, order) + a person's intent → coordinates
```

- `metrics` is a function, `(model) => Metrics`: the lengths the drawing
  works with. They come from the renderer's kit (`drawingMetrics(kit, model)`),
  derived from a few bases (text size, stroke), never from hardcoded px.
  `drawNetworkScene(model)` in `@shumoku/renderer` supplies the kit's metrics
  and is the one-call form to use.
- `boundary` (where the network meets what lies beyond it, which up and down
  are measured from) is decided by `boundaryOf` (`drawing/draw.ts`), in this
  order; an earlier step wins:
  1. `drawing.settings.boundary`. No YAML field or UI sets it today; only code that
     builds the `NetworkModel` can.
  2. Nodes of type `internet`, `external` or `cloud`, and the routing domains
     that links reach.
  3. For each part the cables join that neither reaches, one guessed top
     (`drawing/upstream.ts`): the first device tier present (router, then
     firewall / vpn / cpe, then l3-switch / load-balancer, then l2-switch,
     then access-point; `drawing/tiers.ts`), else the node(s) ending the
     fastest cable, else every node; of those the most central, then the
     one(s) with the most links. This applies per part, also when other parts
     have a boundary. A lone node gets nothing. A node with both a cable and a
     virtual link is not taken as a top.
- Two linked items as far from the boundary are put one above the other by
  device tier; only a pair the tiers do not tell apart is level, side by side.
  Every group is a frame of the one drawing; none is solved on its own.
- The **arrangement** (`drawing/arrangement.ts`) is the relative placement the
  stages settled on, named so a person's intent has something to speak about:
  for each frame (group id; `ROOT_FRAME`, `''`, for the top level) its children
  left to right, each with the rows it holds, by the ids the configuration uses
  (a node, a redundancy set with its members, a segment, a routing domain, a
  group). It decides nothing and holds no coordinate.
- A person's intent is `drawing.order`: by frame, a sparse list of ids whose
  relative order was chosen. `layoutNetwork` reads it from the model itself, so
  the editor and the server bake (`apps/server/api/src/services/derive.ts`)
  draw one model the same way. The engine holds the named children in that
  order and places the rest; a name the drawing has no child for is ignored
  (and kept, so it returns with what it names); one the structure places
  otherwise, such as a free item or a child of another frame, is reported in
  `Arrangement.unmet`. Structure wins over intent, intent over crossing
  reduction.

Sheets (one page per group, with `file` / `pins`) were dropped: nested groups
are drawn on one page. Revisit as a view (a sub-scene cut out of a group)
when large networks need it.

---

## Editor state and edits

The editor keeps the project's `NetworkModel` (`model` in
`apps/editor/src/lib/context.svelte.ts`) and, beside it, the graph drawn
from it in `SvelteMap`s (`diagram.nodes`, `diagram.subgraphs`, a link
array). The panels edit that graph in place. It holds **no layout**: no
positions, ports or routed edges.

```mermaid
flowchart LR
  M[NetworkModel] -->|toNetworkGraph| G[diagram maps<br/>nodes / subgraphs / links]
  G -->|panel edits, commit| G
  G -->|applyGraphEdits| M
  M -->|currentModel| D[layoutNetwork]
  D --> S[Scene]
  D --> A[Arrangement]
  S --> R[ShumokuRenderer]
  R -->|ondrop| H[readDrop]
  A --> H
  H -->|what changed: parent, order| M
```

- A **commit** snapshots the model for undo, runs the edit, and writes what
  changed on the graph back into the model (`applyGraphEdits` in
  `apps/editor/src/lib/network-model-edit.ts`), so YAML-only fields survive.
  Undo and redo replace the model and draw the graph again.
- The diagram page draws `currentModel()` (the model with the edits so far
  applied) through `drawNetworkScene` after a short pause, and hands the
  Scene to `ShumokuRenderer`.
- **Drag** (edit mode): `ShumokuRenderer` reports where a node or group was
  dropped (`ondrop`). `readDrop` (`state/order-hints.ts`) reads it against the
  last solved `Arrangement` and the scene's boxes, the one place a pointer
  becomes a place in the drawing: the frame the element's centre landed in,
  the row of that frame nearest to it, and the two children of that row it
  fell between. It returns only what changed: the group (`config.group`, a
  configuration edit, made through the graph) and the order of the new frame
  (`drawing.order`, merged into the frame's existing list with the moved id
  and its two neighbours, by the engine's own frame order, never by x). A drop
  in the original slot returns nothing and leaves no undo step; a free item or
  a node beside its host takes no order. Coordinates are never stored.
  "Auto-arrange" drops every order. The status badge counts the hints the
  structure overrode (`Arrangement.unmet`).
- Load: every input ends in `loadProject`, which resets state once and
  applies the project (`applyProject`: sanitize, product fix-ups, legacy
  scene migrations), then writes the result back into the model.
- The floor-plan Scene mode (`routes/project/[id]/scene`, the editor's own
  `Scene` type) is separate from the drawing's `Scene`: it places nodes by
  coordinates on a plan and is unchanged. Its scope is the `?focus=` group.

---

## Server

The bake (`apps/server/api/src/services/derive.ts`, run in a worker by
`derive-worker.ts`) resolves the sources into a model (`resolveNetwork` in
`apps/server/api/src/observation/`), draws it with `drawNetworkScene`, and
stores `{ scene }`; `RESOLVER_VERSION` must be bumped when the resolve or
drawing algorithm changes. `resolveNetwork` carries the project's
`drawing.order` into the merged model, and the engine reads it, so the
server's picture of a model is the editor's. The mapping (metrics bindings,
bandwidth overrides) is not part of the baked artifact: it is read on every
request and put on the graph's and the scene's links when served.

---

## Package boundaries

What each package owns, and what it doesn't:

```mermaid
flowchart TB
  subgraph apps[apps/]
    ED[editor<br/>SvelteKit UI, state, routes]
    DOC[docs<br/>SvelteKit]
    CLI[cli<br/>shumoku render]
    SRV[server<br/>topology API]
  end

  subgraph libs[libs/@shumoku/]
    COR[core<br/>input schema, models, YAML]
    CAT[catalog<br/>device/service catalog]
    SDK[plugin-sdk<br/>types, kit, observation, /http]
    RND[renderer<br/>drawing, themes, icons, Svelte/SVG/HTML]
    RPN[renderer-png<br/>resvg]
  end

  subgraph libp[libs/plugins/]
    PAC[arista-cv-cue]
    PAI[aruba-instant-on]
    PGF[grafana]
    PHW[huawei-nce-campus]
    PNB[netbox]
    PNS[network-scan]
    PNR[newrelic]
    PPR[prometheus]
    PZB[zabbix]
  end

  ED --> COR
  ED --> CAT
  ED --> RND

  CLI --> COR
  CLI --> RND
  CLI --> RPN

  SRV --> COR
  SRV --> SDK
  SRV --> RND
  SRV --> CAT
  SRV --> RPN

  CAT --> COR
  SDK --> COR
  RND --> COR
  RPN --> COR
  RPN --> RND

  PAC --> COR
  PAC --> SDK
  PAI --> SDK
  PGF --> SDK
  PHW --> COR
  PHW --> SDK
  PNB --> COR
  PNB --> SDK
  PNS --> COR
  PNS --> SDK
  PNR --> COR
  PNR --> SDK
  PPR --> SDK
  PZB --> COR
  PZB --> SDK
```

**Invariants:**

- **`@shumoku/core` is a pure schema & model layer** — `input/` + `models/`
  (plus dev/test `@shumoku/core/fixtures`) with `js-yaml` as its sole runtime
  dependency. No DOM, no rendering, no plugin/server observation logic.
- **Plugins depend on `plugin-sdk`** (and `core` when emitting topology models
  or reading device/rate helpers) — never on renderers, never on editor. Keeps
  them embeddable anywhere.
- **Renderers depend on `core`** — never on editor or `plugin-sdk`. The drawing
  engine (`drawing/` + `structure/`), themes, icons, and Svelte/SVG/HTML layers
  all live in `@shumoku/renderer`, with `drawing/` and `structure/` kept pure
  JS (enforced by Oxlint).
- **Editor depends on core + catalog + renderer** — its SVG export
  uses the static renderer.
- **Server consumes `core`, `plugin-sdk`, and renderers** — observation
  resolution (`resolveNetwork`, `ObservedModel`, `EntityId`) lives in
  `apps/server/api/src/observation/`, the bake draws a `Scene`
  (`drawNetworkScene`), exports render it with the kit, and the web UI shows it
  with `ShumokuRenderer`.
- **CLI SVG, PNG, and standalone HTML share one drawing** — `drawNetwork`
  makes the scene, `@shumoku/renderer/static` renders it with the kit, and
  `@shumoku/renderer/html` adds the tooltip and pan/zoom runtime shell around
  the same SVG.
- **Only `@shumoku/renderer` and `@shumoku/cli` are published** — the
  renderer publishes core's build inside it (`scripts/pack.ts`, excluding
  `@shumoku/core/fixtures`), and the CLI bundles core and the renderers. Every
  other package is private.
- **Apps don't cross-depend** — editor doesn't import from docs, etc.

The **canonical data shape** is `NetworkModel`: `config`, the configuration
data in the YAML's shape (nodes with their ports and library products and the
attributes a device is recognized by — `address`, `sysName`, `chassisId`, `mac`,
a port's `mac` —, links with their plugs, cable and `via`, groups, segments,
terminations), and `drawing`, how it is drawn (looks, icons, `order`). Nothing
else rides in it: coordinates are the Scene's (the drawing engine's, or the
Editor's floor-plan scenes), and what each source said beyond the configuration
(provenance, attachments, a source's own `vendorIds`, a port's `ifIndex`) is the
merge's input and record (`SourceNetwork.observation` in, `ObservationLayer` out
of `resolveNetwork`), kept beside the model by the Server. The merge matches
nodes on the configuration's attributes and the sources' own ids. Every source,
the project's own configuration included, is a `SourceNetwork` of the same
shape; the merge orders them, nothing more. `NetworkGraph` is a display
projection (`toNetworkGraph(model)`) that the panels edit and the drawing reads
its nodes and links from; it carries nothing of the record and is not an input
format. The Server keeps the record and the registry's entity ids beside the
baked graph, keyed by the ids the graph is served with
(`apps/server/api/src/services/resolved-record.ts`), and its features read
identity there, never off the graph.

### Plugin contract

Data-source plugins (Zabbix, NetBox, Prometheus, Grafana, Aruba Instant On,
Arista CV-CUE, Huawei NCE Campus, New Relic, network-scan) connect shumoku to
external systems through a small contract in `@shumoku/plugin-sdk`. The rule is
**the SDK defines the display contract; plugins conform**. Concretely:

- Plugin SDK types describe what the UI consumes — `Host`, `Alert`,
  `LinkMetrics`, etc. — and contain no plugin-name enums.
- Plugins translate upstream vocabularies (Zabbix priorities,
  Prometheus severities, Aruba health tokens) into SDK vocab at
  their own boundary — never the other way.
- The web app renders plugins generically via `configSchema`; it
  must not branch on `plugin.type`. (#270 is resolved — the
  invariant is now enforced by a vitest guard,
  `apps/server/api/src/plugins/host-branch-guard.test.ts`, which
  fails the build if a `type === '<plugin>'` branch reappears in
  the config surfaces.)

For the full author-facing reference — capability mixins, data
shapes, severity translation table, the three node-state axes, the
passthrough `discoverMetrics` pattern, dev-only `nativeApi` — see
[`plugin-authoring.md`](./plugin-authoring.md).

---

## Camera (pan/zoom)

Camera behaviour — how wheel events, trackpad gestures, pinch and
pointer drags translate into viewport transforms — is deliberately
**not** baked into `@shumoku/renderer`. Different apps want different
policies (the editor wants mouse-wheel-zoom like a CAD tool; a static
share preview wants no camera at all; SSR/CLI has no DOM to attach
to), and a renderer that picks a default for everyone ends up either
wrong-by-default or stuffed with opt-out props.

```mermaid
flowchart LR
  subgraph RND[@shumoku/renderer]
    SVG[SVG output<br/>stable DOM:<br/>g.viewport, g.node[data-id], path.link]
    AC[attachCamera<br/>utility<br/>opt-in]
  end

  subgraph CORE[camera core]
    VIEW["view {x, y, z}"]
    TRF[transform on g.viewport]
  end

  subgraph APP[Host app]
    EDT[editor]
    WID[dashboard widget]
    DET[detail page]
    SHR[share page]
  end

  SVG -.- AC
  AC --> VIEW
  VIEW --> TRF

  EDT --> AC
  WID --> AC
  DET --> AC
  SHR --> AC
```

### API shape

```ts
import { attachCamera } from '@shumoku/renderer'

const camera = attachCamera(svgEl, {
  wheelBehavior: 'pan',             // 'pan' | 'zoom' | 'cooperative' (plain wheel)
  leftDrag: 'none',                 // 'pan' lets a plain left drag pan (a viewer)
})
camera.zoomBy(1.5)
camera.panToNode('device-42')
camera.reset()
camera.detach()                     // cleanup on unmount
```

The renderer always emits a `<g class="viewport">` as its zoom target;
`attachCamera` throws if that element isn't present. Apps that want
**no** camera simply don't call `attachCamera`.

### UX policy (Figma / tldraw / Visio style)

| Input | Result |
|---|---|
| Wheel or trackpad two-finger (plain) | pan (`wheelBehavior: 'zoom'` makes a plain wheel zoom) |
| Ctrl/⌘ + wheel | zoom at cursor |
| Trackpad pinch | zoom at cursor (browser synthesises `ctrlKey=true`) |
| Plain wheel in a dashboard widget | scrolls the page; the diagram says "Ctrl + scroll to zoom" |
| Middle-click drag / Alt+left-drag / Space+left-drag | pan |
| Node / group drag (edit mode) | reported as a drop; becomes order hints (handled in `ShumokuRenderer`) |

### How it works

A small core of its own (no d3-zoom, no wheel-gestures).

- **One view** `{ x, y, z }` in the container's CSS px (`camera-view.ts`). The viewBox is
  read only when the transform is written, so a pan follows the finger 1:1 whatever the
  drawing's size, and a redraw with a new viewBox keeps showing the same place (a fitted
  view stays fitted).
- **One writer**: inputs only queue what they ask for; one animation frame folds it in,
  writes `g.viewport`'s `transform` once, and stops when nothing moves.
- **Wheel** (`camera-wheel.ts`): no device is guessed (browsers cannot tell a mouse from a
  trackpad, and on X11 Chrome or legacy Windows touchpads they do not know either). A plain
  wheel does what `wheelBehavior` says: `pan` (default, as Figma / tldraw / Visio / draw.io),
  `zoom`, or `cooperative` (left to the page, for a dashboard widget, with a "Ctrl + scroll to
  zoom" hint). Ctrl/⌘ + wheel and pinch always zoom; Alt + wheel swaps scroll and zoom.
- **Continuous inputs** (a SpaceMouse) add a velocity with `addMotion`.

### Consumer summary

- **editor** — `attachCamera(svg, { leftDrag })`: left drag pans in view mode, and is the
  marquee / element drag in edit mode. A SpaceMouse drives it through `addMotion`.
- **docs/editor** — same, attached after the WebComponent's
  `customElements.whenDefined('shumoku-renderer')` resolves.
- **server/web TopologyViewer** — takes `camera?: CameraOptions | false`
  as a prop; passes through to `attachCamera`. Widget, detail page
  and share page all use this; the detail and share pages pan with a plain left drag.
- **CLI / PNG / SSR** — don't mount a Svelte component, so never see
  `attachCamera`.

---

## Known gaps

### Hierarchical / multi-sheet editing

Sheets are removed: the drawing engine has no sheet or pin concept, so
nested groups are drawn together on one page and the viewer, the HTML export,
the server and the editor no longer navigate between sheets. Revisit as a view (a
sub-scene cut out of a group) when large networks need it.

### Row intent

A drag records the frame and the order within a row; a drop in another row of
the same frame is read as an order against that row's neighbours, and the row
itself stays the structure's. An intent about rows ("below Y", "level with Y")
is not stored yet. If it is added, it should be relative to other ids, solved
once without it and turned into a `Hints.rank` floor, never an absolute rank
number (see `apps/editor/docs/design/arrangement.md`).
