---
'@shumoku/renderer': patch
'@shumoku/cli': patch
---

The CLI bundle and the interactive IIFE bundle are built with Rolldown instead of esbuild. The CLI's output is unchanged; the IIFE is minified by Rolldown.
