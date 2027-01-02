# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Shumoku is a modern network topology visualization library for Markdown. It enables network engineers to create interactive network diagrams directly in documentation. The project is a TypeScript monorepo using pnpm workspaces, with tasks run by Vite+ (`vp run`). Toolchain versions
(Node.js, pnpm and the workflow linters arbitre and shellcheck) are pinned in `mise.toml` /
`mise.lock`.

## Commands

### Development
```bash
mise install           # Install Node.js, pnpm, arbitre and shellcheck at the versions in mise.toml
pnpm install           # Install all dependencies
pnpm run build         # Build all packages (respects dependency order)
pnpm run dev           # Run all packages in dev mode
pnpm run dev:server    # Run the Server API + Web UI with a loopback dev credential
pnpm run dev:server:request -- GET /api/topologies  # Authenticated dev API request
pnpm run typecheck     # Type check all packages
pnpm run lint          # Lint all packages
pnpm run lint:workflows  # Lint .github/ workflows with arbitre and shellcheck
pnpm run format        # Format with Oxfmt and rsvelte, and apply lint fixes
pnpm run test          # Run tests across packages
```

### Interacting with a running dev server — prefer the API

Prefer `pnpm run dev:server:request -- <METHOD> /api/...` over the
`claude-in-chrome` browser tools for driving a Server dev instance. It's
faster, headless, and scriptable — creating/attaching sources, syncing,
resolving graphs, and reading state are all plain `/api/*` calls. Reserve
`claude-in-chrome` for what genuinely requires eyes on rendered pixels:
verifying a layout/visual change, screenshotting a UI regression, or clicking
through a flow the API can't drive (drag-to-bend, hover states). Don't open
Chrome "just to check" something an API GET would answer just as well.

**This only works if the server was started with `pnpm run dev:server`
specifically** (not the root `pnpm run dev`, not `apps/server`'s own `dev`,
not `pnpm run dev` inside `apps/server/api`) — those all boot the same API
process but skip the credential-generation step, so no Bearer token exists
and every `dev:server:request` call fails. Check first:
`pnpm run dev:server:request -- GET /api/health`. If it errors with
"Development API credential not found", either the server isn't running the
`dev:server` way (ask before restarting it — another process may depend on
the current one) or you'll need the browser / session-cookie login instead.

`pnpm run dev:server` generates a fresh 256-bit Bearer credential for the API
process, stored in the gitignored `apps/server/.shumoku/` directory with
owner-only permissions. Use `pnpm run dev:server:request -- <METHOD> /api/...`
instead of reading or printing the credential yourself. The wrapper refuses
non-API paths and non-loopback destinations. Never pass the token in a URL,
command argument, log, or chat message. This credential is `NODE_ENV=development`
+ loopback-only.

For live/streaming needs (watching a value change over time instead of
polling), prefer an SSE endpoint (`text/event-stream`, plain HTTP — readable
with `curl`/`fetch`, no WebSocket client needed) over `/ws`. `/ws` is
authenticated but full-duplex — the browser UI uses it because it sends
messages back (`subscribe`/`filter`/`setInterval`) to change what it's
watching without reconnecting. An agent/script watching read-only usually
doesn't need that: see `streamSSE` in `apps/server/api/src/api/share.ts` for
the existing pattern (share-token-scoped public dashboards, subscription
fixed at connect time). If the thing you need to watch has no SSE endpoint
yet, that's a gap to flag/fix, not a reason to reach for `/ws`.

### Package-specific
```bash
# Run the static documentation site
cd apps/docs && pnpm run dev

# Run tests for core package only
cd libs/@shumoku/core && pnpm run test

# Watch mode for core development
cd libs/@shumoku/core && pnpm run dev
```

## Architecture

### Monorepo Structure
```
libs/
  @shumoku/core              ← (private) pure schema/models (`input/`, `models/`, YAML reader/writer, `fixtures/` subpath; only depends on `js-yaml`)
  @shumoku/renderer          ← (published) drawing/structure engine, themes, icons, Svelte kit, static SVG, standalone HTML. Publishes core inside it
  @shumoku/renderer-png      ← (private) PNG renderer for the CLI and the Server (depends on renderer, @resvg/resvg-js)
  @shumoku/catalog           ← (private) device / service catalog (vendor, model, sysObjectID)
  @shumoku/plugin-sdk        ← (private) plugin types, pure plugin-kit, identity, observation model types (`@shumoku/plugin-sdk`) + Node HTTP client/pagination (`@shumoku/plugin-sdk/http`)
  plugins/                   ← (private) all bundled in the Server
    grafana/                 ← Grafana plugin (alerts)
    netbox/                  ← NetBox plugin (topology, hosts)
    prometheus/              ← Prometheus plugin (metrics, hosts, alerts)
    zabbix/                  ← Zabbix plugin (topology, metrics, hosts, auto-mapping, alerts)
    aruba-instant-on/        ← hosts, metrics, alerts
    arista-cv-cue/           ← topology, hosts, metrics, alerts
    huawei-nce-campus/       ← topology, hosts, metrics, alerts
    newrelic/                ← topology, hosts, metrics, alerts
    network-scan/            ← SNMP / LLDP discovery

apps/
  cli/     ← CLI tool (shumoku render)
  docs/    ← Documentation site (SvelteKit, Cloudflare)
  server/  ← Real-time visualization server
```

The public website and browser Playground live in the separate
`shumoku-dev/shumoku-website` repository and consume published `@shumoku/*` packages.

### Core Library (`@shumoku/core`)

**Input** (`src/input/model.ts`): the YAML's shape, as plain TS types (`inputModel` namespace)
- `Network` with `nodes`, `links` (two `endpoints`), `groups`, `segments`, `redundancy`,
  `routingDomains`. The YAML reference in the docs is generated from these types' comments.

**Models** (`src/models/`)
- `NetworkModel` - the project's truth, two things: `config` (the configuration data, in the
  YAML's shape: nodes with their `ports`, `productId`, `platform` / `service` / `resource`, and
  the attributes a device is recognized by — `address`, `sysName`, `chassisId`, `mac`, a port's
  `mac`; links with each end's `plug`, the `cable` and `via`; `terminations`) and `drawing`
  (looks, icons and `order`, keyed by id). No coordinates, no observation.
- `DrawingLayer.order` - the one intent a person adds before coordinates: by frame (group id, or
  `ROOT_FRAME` `''`), a sparse list of the nodes, redundancy sets and groups whose relative order
  was chosen. Ids the drawing has no child for are ignored, not removed; `layoutNetwork` / `drawNetwork` reads it
- `readNetworkModel()` / `writeNetworkModel()` - YAML text ⇄ `NetworkModel`
- `toNetworkGraph(model)` - draws a model as a `NetworkGraph` for layout and the
  renderers; `fromNetworkGraph()` splits a graph back into a model (`applyGraphEdits()` lives in `apps/editor/src/lib/network-model-edit.ts`)
- `NetworkGraph` (`Node`, `Link`, `Subgraph`) - the drawing graph; not an input format

**Fixtures** (`@shumoku/core/fixtures`): shared demo network (`sampleNetworkModel()`, `sampleNetworkYaml`), excluded from `@shumoku/renderer`'s published `pack/`

### Plugin SDK (`@shumoku/plugin-sdk`, private)

Two entry points:
- **`@shumoku/plugin-sdk`** (browser & Node safe):
  - Plugin capability interfaces (`DataSourcePlugin`, `TopologyCapable`, `HostsCapable`, `MetricsCapable`, `AlertsCapable`, `AutoMappingCapable`, `MetricsData`, `MetricsMapping`, `Alert`, `AlertSeverity`, `Origin`, `PluginOrigin`, `OriginNetwork`)
  - Pure plugin-kit helpers (`mapAlertmanagerSeverity`, `parseAlertmanagerAlerts`, `flattenObject`, `deviceAttributes`, `vendorIdsOf`, `buildIdentity`, `mapWithConcurrency`, `validateAgainstSchema`, `validateTopologyIdentityContract`)
  - Identity helpers (`identity.ts`) and shared observation model types (`SourceNetwork`, `ObservationLayer`, `NodeObservation`, `PortObservation`, `LinkObservation`, `SubgraphObservation`, `Identity`, `Provenance`, `RegionIdentity`, `ScopeFilter`, `MembershipCriterion`, `NodeExclusion`, `sourceToGraph`)
- **`@shumoku/plugin-sdk/http`** (Node-only): HTTP client (`createHttpClient`) + pagination (`paginate`)

Observation integration (`resolveNetwork(project, snapshots)`, `discovery-policy.ts`, `metrics-binding.ts`, `interface-name.ts`, `ObservedModel`, `Attachment`, `EntityId`) lives in `apps/server/api/src/observation/`. Every contribution, the project's configuration and each source's discoveries alike, is a `SourceNetwork` (`network` + `observation` + `drawing`); `resolveNetwork()` matches nodes on the configuration's attributes (plus `vendorIds` in observation) and returns `{ model, observation }` (`ObservedModel`). `toNetworkGraph(model)` draws the model alone: the graph, the Scene and the renderers carry no identity, provenance, attachments or entity ids; the Server keeps those in the record beside the baked graph (`apps/server/api/src/services/resolved-record.ts`).

### Renderer (`@shumoku/renderer`)

**Drawing & Structure** (`src/drawing/`, `src/structure/` — kept pure JS via `oxlint.config.ts` `pureDrawingImports`, no Svelte/DOM/`node:*` imports): the serial drawing engine. Everything discrete (ranks, left-right
order, corridors, routes, line order) is decided from relations before any coordinate; the
coordinates are then solved once per axis. Up/down is measured from the boundary, which
`boundaryOf` (`drawing/draw.ts`) decides in this order, an earlier step winning: (1)
`drawing.settings.boundary` (no YAML field or UI sets it today; only code that builds the
model); (2) `type: internet` / `external` / `cloud` nodes and the routing domains that links
reach; (3) for each part the cables join that neither reaches, one guessed top
(`drawing/upstream.ts`): the first rung of the type ladder present (router, then firewall / vpn /
cpe, then l3-switch / load-balancer, then l2-switch, then access-point), else the node(s) ending
the fastest link, else every node, and of those the most central. (3) applies per part, also when
other parts have a boundary; a lone node gets nothing. A node with both a cable and a virtual link
is not taken as a top. Two linked nodes as far from the top are put one above the other by device
tier (`TIERS` in `drawing/tiers.ts`); only a pair the types do not tell apart stands side by
side. Every group is a frame in the one drawing; no group is solved on its own.
- `layoutNetwork(model, { metrics })` - a `NetworkModel` → `Drawing`: the `Scene` (boxes, ports,
  wires) and the `Arrangement` it was solved from (each frame's children left to right with the
  rows they hold, by id, no coordinate; plus `unmet`, the order hints the structure overrode).
  `drawNetwork` is the same keeping the scene. `metrics` is a function `(model) => Metrics`; in
  practice use `layoutNetwork(model)` / `drawNetworkScene(model)` from `@shumoku/renderer`,
  which supply the kit's metrics
- `layoutDrawing()` - the layout behind it; `DrawHints` (`siblings`) is what `drawing.order` becomes
- `layoutNetwork` reads `model.drawing.order` itself, so the Editor
  (`apps/editor/src/routes/project/[id]/diagram/+page.svelte`) and the Server bake
  (`apps/server/api/src/services/derive.ts`) draw one model the same way. The Editor reads a drop
  against the last `Arrangement` (`apps/editor/src/lib/state/order-hints.ts`) and writes only
  what changed: the group (a configuration edit) and the frame's order (an intent)
- The old tiered engine and ELK are gone; do not reintroduce either

**Themes & Icons** (`src/themes/`, `src/icons/`, `src/diagram-presentation.ts`):
- `lightTheme`, `darkTheme` presets, `createTheme()`, `mergeTheme()`, OKLCH tone helpers
- Built-in device SVG icons (`resolveIcon`, `classifyIcon` incl. `device:<DeviceType>` tokens, `sanitizeIconSvg`)

**Static** (`@shumoku/renderer/static`, no Svelte needed): the kit draws the `Scene`
- `drawNetworkScene(model, options)` - model → `Scene` with the kit's metrics
- `renderNetworkSvg(model, options)` / `renderSceneSvg(scene, options)` - SVG string
- `renderGraphToSvg(graph)` - takes a `NetworkGraph`. The SVG functions' `theme` option is a
  `Theme` object (e.g. `darkTheme`); `@shumoku/renderer/html`'s `theme` is `'light' | 'dark'`
- Also in the static entry: icon fetch (`fetchIconAsDataUrl`, `src/icon-fetch.ts`) for the PNG
  renderer, and the brand logo, theme CSS and interactive runtime types for the HTML renderer
- `ShumokuRenderer` (Svelte) draws a scene interactively (pan/zoom, selection)

**HTML** (`@shumoku/renderer/html`, no Svelte needed; built with `static` by `vite.static.config.ts`)
- `render(svg, options)` - the drawn SVG in a standalone page with pan/zoom, tooltips
- `renderHtml(model)`, `renderSceneHtml(scene)`, `renderGraphToHtml(graph)` - convenience wrappers
- IIFE bundle for interactive features (`@shumoku/renderer/html/iife-string`). Hierarchical sheets were removed; the whole network is one page

**Publishing**: npm gets `pack/` (`publishConfig.directory`), which `scripts/pack.ts` (`build:publish`,
run by the root `build:packages`) assembles from `dist/` with core's build as `dist/core/`. The
workspace uses `dist/` with core as a package

### Renderer PNG (`@shumoku/renderer-png`, private)

- `renderNetworkPng(model, options)` - model → PNG `Buffer` (Node.js only, requires @resvg/resvg-js)
- `renderSvgToPng(svg, options)` - rasterize an SVG string; `renderGraphToPng(graph)` for a graph

### Plugins (`libs/plugins/`)

Plugins implement `DataSourcePlugin` from `@shumoku/plugin-sdk` and depend only on `@shumoku/plugin-sdk` (and `@shumoku/core` / `@shumoku/catalog` where needed — never `@shumoku/renderer`).
- **grafana**: Alerts via Alertmanager API or webhook
- **netbox**: Topology and hosts from NetBox DCIM/IPAM
- **prometheus**: Metrics, hosts, alerts from Prometheus/Alertmanager
- **zabbix**: Topology (hosts + LLDP neighbor links), metrics, hosts, auto-mapping, alerts from Zabbix
- **aruba-instant-on**: Hosts, metrics, alerts from the (unofficial) Aruba Instant On portal API
- **arista-cv-cue**: Topology (AP↔switch from LLDP uplinks), hosts (APs + uplink switches), metrics, alerts from the Arista CV-CUE (CloudVision CUE) Wi-Fi Open API (session auth)

**Plugin contract invariants** (see `apps/docs/content/project/plugin-authoring.md` for the full reference):
- Plugin SDK / core types are the display contract. Plugins translate their upstream vocabulary
  (Zabbix priorities, Prometheus severities, Aruba health tokens) into neutral
  vocab at the plugin boundary — never widen shared types with plugin-name literals.
- `Alert.source` is `string`, not a union of plugin names. New plugins must not
  require edits to `@shumoku/plugin-sdk`, `@shumoku/core`, or `apps/server/web/src/lib/types.ts`.
- `AlertSeverity` is the neutral CVSS-style scale `'critical' | 'high' | 'medium' | 'low' | 'info' | 'ok'`.
  Don't reintroduce Zabbix-flavored values (`disaster` / `average` / `information`).
- `DiscoveredMetric.value` is `number | string | boolean`. The "All metrics" panel
  is a passthrough dump — plugins should walk the upstream record generically
  (use `flattenObject` from `@shumoku/plugin-sdk`) rather than enumerating fields.
- The web app renders plugin config through `configSchema` via one generic
  `SchemaForm`, never per-plugin branches (#270 resolved). A vitest guard
  (`apps/server/api/src/plugins/host-branch-guard.test.ts`) fails the build if a
  `type === '<plugin>'` branch reappears in the config surfaces.
- Plugins reuse shared helpers, not re-rolled copies: `@shumoku/plugin-sdk`
  (severity / Alertmanager parse / `flattenObject` / `stampObserved` / `validateAgainstSchema`
  / `mapWithConcurrency` / `validateTopologyIdentityContract`) and `@shumoku/plugin-sdk/http` (`createHttpClient` / `paginate`).
  Bundled plugins self-describe via `registerDescriptor({...configSchema}, factory)`.
- Topology plugins obey the **identity contract** (checked by
  `validateTopologyIdentityContract` from `@shumoku/plugin-sdk`; every topology plugin has a
  test running it over fixture output): every node carries at least one of the
  configuration's device attributes (`address`, `chassisId`, `sysName`, `mac`, via
  `deviceAttributes(...)`) or a non-empty `vendorIds` entry in its observation; every
  port has a non-empty name, which is its interface name. Semantically, `sysName` is the
  device's *self-reported* sysname — never an operator display string (those go
  in `label`); polluted sysName mints duplicate entities (#581).

When in doubt, refuse to add `plugin.type === 'foo'` branches anywhere outside
the plugin's own `libs/plugins/foo/` directory.

### Data Flow
```
YAML input → readNetworkModel() → NetworkModel → drawNetwork() → Scene → renderSceneSvg / renderSceneHtml / renderNetworkPng() → Output
Server: resolveNetwork(project, snapshots) → ObservedModel → drawNetworkScene(model) → baked {scene}
Plugin fetchTopology() → OriginNetwork[] → (server resolve) → ObservedModel → NetworkGraph
```

`renderNetworkSvg(model)` does the whole path (draw, then the kit's SVG). Icons are resolved from
`libs/@shumoku/renderer/src/icons/`; the layout needs no icon sizes fetched first.

## Documentation

ドキュメントの正本は読者・対象ごとに1箇所。**二重に書かない。**

- **利用者向け（docs.shumoku.dev）**: 手で書く文書は `apps/docs/content/` に置く。
  - Server の操作の手順: `content/server/guides/` に `*.guide.ja.md` と `*.guide.en.md` を書く。
    UI の操作を追う guide は、UI の隣の `*.journey.ts` を frontmatter の `journeyFile` で指す。
  - そのほかのページ: `content/<owner>/`（`project`、`editor`、`server`）に `.md` を書き、
    id・title・description・route などを frontmatter に書く。
  - GitHub や npm が表示する README などは置き場所を変えず、`apps/docs/docs.manifest.json` に
    登録する。
  - API・CLI・YAML・プラグインのリファレンス: Docs のビルドがコードから生成する。説明は TSDoc、
    コマンドの定義、`configSchema` などコードの中を直す。
  - **`apps/docs/.generated/` は生成物なので直接編集しない。**
- **開発・設計メモ（サイトに出ない）**: 各アプリの `docs/` か、プロジェクト横断のものは
  ルート `docs/`（releasing 等）に置く。`apps/docs/content/` の外にあり
  `apps/docs/docs.manifest.json` にも登録していない `.md` は、サイトに載らない。
- **利用者に見える挙動（YAML 構文、CLI、server の機能・設定、プラグイン）を変える PR では、
  対応する guide か、サイトに載る文書を同じ PR で更新する。** guide は
  日本語が正本。英語版の `canonicalDigest` が日本語版と合わないと Docs の生成が失敗するので、
  日本語版を変えたら英語版を直して `canonicalDigest` を更新する。

## Versioning & Releases

完全な手順は **`docs/releasing.md`** が source of truth。Shumoku は成果物ごとに
独立したリリースストリームを持ち、**モノレポ全体の単一バージョンは存在しない**。

### エージェントが守るルール（重要）

- **PR をマージしても何も publish/deploy されない。** リリースは別の意図的な操作
  （npm は release PR のマージ、Server は `server-v*` タグ push、Editor は main マージ）。
  普段の機能 PR では「リリース予約」を積むだけ。
- **npm に公開するのは `@shumoku/renderer` と `@shumoku/cli` だけ。** ほかのパッケージは
  private で、changeset に名前を書けない（書くと release PR がその changeset を消費しない）。
- **公開パッケージか、それが取り込む private なパッケージを変更したら、同じ PR に
  changeset を必ず入れる**：`pnpm run changeset`（対象パッケージ + bump 種別を選ぶ）。
  core を変えたら `@shumoku/renderer` と `@shumoku/cli` を、`renderer-png` を変えたら
  `@shumoku/cli` を名指しする。CI の `changeset` ジョブ（`changeset status` と
  `scripts/bundled-release.ts`）が未添付の PR を落とす。リリース不要な変更（テスト・内部
  リファクタ）は `pnpm exec changeset add --empty` で明示する。
- **バージョンを手で書き換えない。** Server/Editor は必ず
  `pnpm run version:server <X.Y.Z>` / `pnpm run version:editor <X.Y.Z>` を使う
  （`package.json` + Helm Chart を一括同期）。CI の
  `version:products:check` が不整合を落とす。
- **`@shumoku/renderer` と `@shumoku/cli` は独立バージョン**（`linked: []`）。
  番号は揃わなくてよい。

### bump 種別の選び方

- 0.x の間は基本 **patch** を使う
- **minor** は大きな新機能追加・新しい公開API追加時のみ
- **major** は 1.0.0 リリース時または破壊的変更時
- 迷ったら patch

### 人間がレビュー時に検証できること

- `.changeset/*.md` がそのまま「どのパッケージを、なぜ、どの bump で出すか」の
  レビュー可能な意図表明になる。
- リリース自体は別 PR（`chore: release packages`）のマージで起きるため、公開前に
  必ず人間の承認が挟まる。

## Code Style

- Oxfmt and Oxlint (bundled with Vite+) for formatting and linting; rsvelte for `.svelte` files.
  The settings are in `oxfmt.config.ts` and `oxlint.config.ts`
- Single quotes, no semicolons, trailing commas
- 100 character line width
- ESM modules (`"type": "module"`)

### Lint Rules (IMPORTANT)
コミット前に必ず `pnpm exec vp check --no-error-on-unmatched-pattern <変更ファイル>` を実行して、lint と整形のエラーがないか確認する。このオプションがないと、Oxlint や Oxfmt が扱わないファイル（`package.json` だけ、`.yml` だけなど）を渡したときに失敗する。`.svelte` を変更したら、`pnpm exec rsvelte lint <ファイル>` と `pnpm exec rsvelte format --check <ファイル>` も実行する。

- **Non-null assertion (`!`) は使わない** — optional chaining (`?.`) またはガード句 (`if (!x) return/continue`) を使う
- **`any` は原則使わない** — 外部ライブラリのWASMバインディング等でやむを得ない場合のみ `// oxlint-disable-next-line typescript/no-explicit-any -- <理由>` で抑制
- **`for...of` を使う** — `for (const item of array)` または `for (const [i, item] of array.entries())` を使う。通常の `for (let i = 0; ...)` は使わない
- **未使用変数/importを残さない** — Oxlint が検出する（`.svelte` の中は検出しない）。`_` プレフィックスで意図的な未使用を明示
- **import順序** — Oxfmt の `sortImports` に従う（整形で自動修正される）
- **引数を破壊的に変更しない** — 引数を変更する場合はコピーして変更後の値を返す（lint では検査しない）

## Key Types

The input is a network YAML, not a `NetworkGraph`. Write the YAML, read it with
`readNetworkModel`, then draw it with `drawNetwork` / `renderNetworkSvg`. `NetworkGraph`
(`version`, `name`, `nodes`, `links`, `subgraphs?`, `settings?: GraphSettings`, ...) is only the
display projection `toNetworkGraph(model)` makes for the drawing and the renderers.

```typescript
// Draw a model
import { readNetworkModel } from '@shumoku/core'
import { renderNetworkSvg } from '@shumoku/renderer/static'
import { renderHtml } from '@shumoku/renderer/html'
import { renderNetworkPng } from '@shumoku/renderer-png'

const model = readNetworkModel(yamlText)
const svg = renderNetworkSvg(model)
const html = renderHtml(model)
const png = await renderNetworkPng(model, { scale: 2 })

// Only when a NetworkGraph is already in hand (a display projection, not an input)
import { renderGraphToSvg } from '@shumoku/renderer/static'
const svg2 = await renderGraphToSvg(graph)
```

## Testing

Tests use the shared sample network from `@shumoku/core/fixtures`:

```typescript
import { toNetworkGraph } from '@shumoku/core'
import { sampleNetworkModel, sampleNetworkYaml } from '@shumoku/core/fixtures'
const graph = toNetworkGraph(sampleNetworkModel()) // YAML text is `sampleNetworkYaml`
```

`libs/@shumoku/renderer/src/tests/golden/golden.test.ts` pins the drawing of fixed networks. A PR that
changes a drawing on purpose runs `pnpm run test:golden -u` in `libs/@shumoku/renderer` and checks
which drawings changed; a pure refactor must pass it unchanged.
