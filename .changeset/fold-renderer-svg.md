---
'@shumoku/renderer': patch
'@shumoku/renderer-html': patch
'@shumoku/renderer-png': patch
'shumoku': patch
---

`@shumoku/renderer-svg` is folded into `@shumoku/renderer/static` and is no longer published. Import its names from `@shumoku/renderer/static` instead: `renderNetworkSvg`, `renderSceneSvg`, `drawNetworkScene`, `renderGraphToSvg`, `fetchIconAsDataUrl`, `clearIconCache`, `DEFAULT_ICON_FETCH_TIMEOUT`, `generateThemeCSS`, `BRANDING_ICON_SVG`, `LOGO_PATHS`, `LOGO_VIEWBOX`, and the `InteractiveOptions` / `InteractiveInstance` types. `@shumoku/renderer-html`, `@shumoku/renderer-png` and `shumoku` depend on `@shumoku/renderer` directly.
