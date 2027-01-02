---
'@shumoku/renderer': patch
'@shumoku/cli': patch
---

Move the drawing and structure engines (`drawing/` and `structure/`) from `@shumoku/core` into `@shumoku/renderer`, leaving `@shumoku/core` as a pure schema and data-model package while exporting the drawing types (`Drawing`, `DrawingScene`, `Arrangement`, `OrderIntent`, `ArrangedChild`, `DrawHints`, `DrawingIssue`, `DrawOptions`) from `@shumoku/renderer` and `@shumoku/renderer/static`.
