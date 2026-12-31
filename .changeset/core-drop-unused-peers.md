---
'@shumoku/renderer': patch
'@shumoku/cli': patch
---

Drop the optional peer dependencies on `react` and `@pixi/react`, which core does not use. Package managers that install optional peers no longer pull React and PixiJS in with core.
