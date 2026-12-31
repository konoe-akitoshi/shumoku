---
'@shumoku/renderer': minor
'@shumoku/cli': minor
---

Require Node.js 22 or later. `@shumoku/renderer` and `@shumoku/cli` now declare `engines.node: ">=22"`, because they depend on Nano ID 6, which supports Node.js 22 and later only. Node.js 18 and 20 are no longer supported. Browsers are not affected.
