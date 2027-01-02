---
'@shumoku/renderer': patch
'@shumoku/cli': patch
---

Drop `nanoid` and `zod` runtime dependencies from `@shumoku/renderer` (and the bundled `@shumoku/core`) after moving Editor-only modules (`ids`, `network-document`, `port-compatibility`, `network-model-edit`) into `@shumoku/editor`.
