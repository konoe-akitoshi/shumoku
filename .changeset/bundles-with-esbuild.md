---
'@shumoku/cli': patch
'@shumoku/renderer-html': patch
---

The CLI bundle and the interactive IIFE bundle are built with esbuild instead of Bun. The CLI's output is unchanged; the IIFE is minified by esbuild.
