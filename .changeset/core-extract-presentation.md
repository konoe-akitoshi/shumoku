---
'@shumoku/renderer': patch
'@shumoku/cli': patch
---

Move presentation layers (`themes/`, `icons/`, and `diagram-presentation.ts`) from `@shumoku/core` into `@shumoku/renderer` (re-exported from both `@shumoku/renderer` and `@shumoku/renderer/static`), add `device:<DeviceType>` icon token support in `classifyIcon`/`resolveIcon`, and drop `dompurify` and `jsdom` from `@shumoku/core`.
