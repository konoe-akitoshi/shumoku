# @shumoku/renderer

The renderer of [Shumoku](https://github.com/konoe-akitoshi/shumoku) network diagrams. It reads a network YAML and draws it as an SVG string, as a standalone HTML page with pan, zoom and tooltips, or live in a [Svelte](https://svelte.dev) app. The drawing engine is inside: there is no other package to install.

PNG output and the command line are in [`@shumoku/cli`](../../../apps/cli).

## Install

```bash
npm install @shumoku/renderer
```

In Node.js, the renderer runs on Node.js 22 or later. Svelte 5 is needed only for the Svelte components (`@shumoku/renderer` and `@shumoku/renderer/components/ShumokuRenderer.svelte`). `@shumoku/renderer/static` and `@shumoku/renderer/html` run in Node and need no Svelte.

## Quick start

```typescript
import { darkTheme, readNetworkModel, renderNetworkSvg } from '@shumoku/renderer/static'
import { renderHtml, setIIFE } from '@shumoku/renderer/html'
import { INTERACTIVE_IIFE } from '@shumoku/renderer/html/iife-string'

const model = readNetworkModel(`
nodes:
  - { id: rt-01, type: router }
  - { id: sw-01, type: l3-switch }
links:
  - endpoints: [{ node: rt-01, port: lan1 }, { node: sw-01, port: ge-0/0/0 }]
    speed: 10G
`)

// An SVG string. `theme` is a Theme object; when absent, the model's own setting decides, then light.
const svg = renderNetworkSvg(model, { theme: darkTheme })

// A standalone page. Give it the interactive runtime first, or the page has no pan and zoom.
setIIFE(INTERACTIVE_IIFE)
const html = renderHtml(model, { title: 'Edge' })
```

## Entry points

| Path | What it holds |
|------|---------------|
| `@shumoku/renderer` | The Svelte kit: `Diagram`, `drawNetworkScene`, `layoutNetwork`, the camera (`attachCamera`), SVG coordinates and overlay types |
| `@shumoku/renderer/components/ShumokuRenderer.svelte` | `ShumokuRenderer`: draws a `Scene` with selection, context menu, marquee and overlays |
| `@shumoku/renderer/static` | SVG strings, for Node and server rendering (below) |
| `@shumoku/renderer/html` | Standalone HTML pages (below) |
| `@shumoku/renderer/html/iife-string` | `INTERACTIVE_IIFE`: the page's interactive runtime as a string |
| `@shumoku/renderer/html/iife` | The same runtime as a script file |
| `@shumoku/renderer/html/style.css` | An optional stylesheet of the page's CSS variables |
| `@shumoku/renderer/wc` | A custom element |

`@shumoku/renderer` and `@shumoku/renderer/static` also export what a model needs: `readNetworkModel`, `writeNetworkModel`, `lightTheme`, `darkTheme`, and the types `NetworkModel`, `NetworkGraph`, `DrawingScene`, `Theme` and `ThemeType`.

## `@shumoku/renderer/static`

| Export | Description |
|--------|-------------|
| `renderNetworkSvg(model, options?)` | A `NetworkModel` drawn and rendered as an SVG string |
| `drawNetworkScene(model, options?)` | The scene (`Scene`): where every box and line stands |
| `renderSceneSvg(scene, options?)` | A scene already drawn, as an SVG string |
| `renderGraphToSvg(graph, options?)` | `async`. A `NetworkGraph` through the same path, in the graph's theme |
| `fetchIconAsDataUrl`, `clearIconCache`, `DEFAULT_ICON_FETCH_TIMEOUT` | Fetch a URL icon as a `data:` URL, for a rasterizer with no network access |
| `generateThemeCSS`, `BRANDING_ICON_SVG`, `LOGO_PATHS`, `LOGO_VIEWBOX` | Theme variables and the Shumoku mark, for a page that embeds the SVG |

## `@shumoku/renderer/html`

| Function | Description |
|----------|-------------|
| `renderHtml(model, options?)` | A `NetworkModel` drawn as an interactive page |
| `renderSceneHtml(scene, options?)` | The same for a scene already drawn |
| `renderGraphToHtml(graph, options?)` | The same for a `NetworkGraph` |
| `render(svg, options?)` | Wrap an SVG you drew yourself |
| `setIIFE(iife)`, `getIIFE()` | The interactive runtime the pages inline |
| `initInteractive(options)` | Wire up pan, zoom and tooltips on an SVG already in a browser page |

The options are `title`, `branding` (the "Made with Shumoku" badge, default on), `toolbar` (default on) and `theme` (`'light'` or `'dark'`). Drawing options (`base`, `text`) are not accepted: draw the SVG with `renderNetworkSvg(model, { base, text })` and wrap it with `render(svg, options)`.

## Replaced packages

`@shumoku/renderer-svg`, `@shumoku/renderer-html`, `@shumoku/renderer-png`, `@shumoku/core`, `@shumoku/catalog`, `@shumoku/plugin-sdk`, `shumoku` and the `shumoku-plugin-*` packages are no longer published.

| Was | Now |
|-----|-----|
| `@shumoku/renderer-svg` | `@shumoku/renderer/static` |
| `@shumoku/renderer-html` | `@shumoku/renderer/html` |
| `@shumoku/renderer-html/iife-string` | `@shumoku/renderer/html/iife-string` |
| `@shumoku/core` (`readNetworkModel`, themes, model types) | `@shumoku/renderer/static` or `@shumoku/renderer` |
| `@shumoku/renderer-png` | `shumoku render -f png` from `@shumoku/cli` |

## License

AGPL-3.0-only. For commercial licensing, contact contact@shumoku.dev.

## UI kit catalog

`catalog/index.html` は `src/kit/` の部品（NodeCard / Wire / Port / WireCaption / GroupFrame /
Hull）とトークン・色の一覧です。エンジンと kit のビルド済み JS（`core/dist`、`renderer/dist`）を
そのまま import してページの中で描くので、生成物も専用コマンドもありません。

ブラウザは `file://` からモジュールを読めないので、リポジトリのルートを静的サーバーで配って開きます:

```bash
npx serve .
```

→ http://localhost:3000/libs/@shumoku/renderer/catalog/

kit を直したら、いつもの `pnpm run build`（または `dev`）の後にページを再読み込みします。
見本のネットワークは `catalog/specimens.js`。
