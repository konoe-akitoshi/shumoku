# @shumoku/renderer

Canonical renderer for [Shumoku](https://github.com/konoe-akitoshi/shumoku) diagrams. It provides both the live [Svelte](https://svelte.dev) renderer used by the editor and server UI, and a framework-free static SVG entry point used by CLI, PNG, and SSR consumers.

> The interactive entry requires Svelte 5. Static consumers should import `@shumoku/renderer/static`; it does not mount or compile a Svelte component.

## Install

```bash
npm install @shumoku/renderer @shumoku/core svelte
```

For static-only consumers, Svelte is not required at runtime:

```typescript
import { drawNetworkScene, renderNetworkSvg, renderSceneSvg } from '@shumoku/renderer/static'

const svg = renderNetworkSvg(model, { theme }) // draw a NetworkModel and render it
const scene = drawNetworkScene(model) // or keep the scene,
const again = renderSceneSvg(scene, { theme }) // and render it as often as needed
```

`theme` is a `Theme` object (`lightTheme`, `darkTheme`, ...), not a string. When it is absent, the model's own drawing setting decides, then light.

`@shumoku/renderer/static` replaces `@shumoku/renderer-svg`, which is no longer published. Import the same names from here.

## What it provides

| Area | Exports |
|------|---------|
| **Viewer** | `ShumokuRenderer` (`@shumoku/renderer/components/ShumokuRenderer.svelte`): draws a `Scene` with selection, context menu, marquee and overlays |
| **Kit** | `Diagram`, `drawingMetrics`, `createKit`: the one component that draws a scene, interactive and static |
| **Drawing** | `drawNetworkScene`: a model drawn as a scene (browser and server) |
| **Camera** | `attachCamera` (opt-in pan/zoom), `Camera`, `CameraOptions`, `PanFilter` |
| **SVG coordinates** | `screenToSvg`, `screenToWorld`, `svgToScreen`, `svgPointToContainer`, `svgRectToContainer`, `polylineOffsetPath` (a lane beside a wire) |
| **Overlays** | typed snippet hooks for custom node / link / port / subgraph rendering (`RendererOverlaySnippets`); a link overlay gets the wire's polyline and corner radii |
| **Static SVG** | from `@shumoku/renderer/static`: `renderNetworkSvg`, `renderSceneSvg`, `drawNetworkScene`, and `renderGraphToSvg` (`async`, a `NetworkGraph` in the graph's theme): CLI, PNG, and SSR |
| **Static helpers** | from `@shumoku/renderer/static`: `fetchIconAsDataUrl`, `clearIconCache`, `DEFAULT_ICON_FETCH_TIMEOUT` (embed URL icons, as the PNG renderer does); `generateThemeCSS`, `BRANDING_ICON_SVG`, `LOGO_PATHS`, `LOGO_VIEWBOX`, and the `InteractiveOptions` / `InteractiveInstance` types (for pages that embed the SVG, as the HTML renderer does) |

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
