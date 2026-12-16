---
'@shumoku/renderer': patch
'@shumoku/cli': patch
---

Bundlers drop what an app does not use from `@shumoku/renderer`. The package declares `sideEffects` (only its CSS and the `wc` entry, which registers `<shumoku-renderer>`, have any), and reading and writing the network YAML no longer shares a module with drawing, so drawing a model leaves js-yaml out. In a Vite build for the browser, `readNetworkModel` alone goes from 186 KB to 55 KB, `renderNetworkSvg` from 369 KB to 233 KB and `ShumokuRenderer.svelte` from 264 KB to 128 KB.
