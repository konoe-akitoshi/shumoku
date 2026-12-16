---
'@shumoku/renderer': minor
'@shumoku/cli': patch
---

`@shumoku/renderer` is the one Shumoku library on npm. The drawing engine is inside it: install `@shumoku/renderer` alone. `@shumoku/renderer-svg`, `@shumoku/renderer-html`, `@shumoku/renderer-png`, `@shumoku/core`, `@shumoku/catalog`, `@shumoku/plugin-sdk`, `shumoku` and the `shumoku-plugin-*` packages are no longer published.

- `@shumoku/renderer-svg` → `@shumoku/renderer/static`, with the same names (`renderNetworkSvg`, `renderSceneSvg`, `drawNetworkScene`, `renderGraphToSvg`, `fetchIconAsDataUrl`, `clearIconCache`, `DEFAULT_ICON_FETCH_TIMEOUT`, `generateThemeCSS`, `BRANDING_ICON_SVG`, `LOGO_PATHS`, `LOGO_VIEWBOX`, `InteractiveOptions`, `InteractiveInstance`).
- `@shumoku/renderer-html` → `@shumoku/renderer/html`, and `@shumoku/renderer-html/iife-string`, `/iife` and `/style.css` → `@shumoku/renderer/html/iife-string`, `/html/iife` and `/html/style.css`.
- From `@shumoku/core`, `@shumoku/renderer` and `@shumoku/renderer/static` export `readNetworkModel`, `writeNetworkModel`, `lightTheme`, `darkTheme` and the types `NetworkModel`, `NetworkGraph`, `DrawingScene`, `Theme` and `ThemeType`.
- PNG: `shumoku render -f png` from `@shumoku/cli`.
