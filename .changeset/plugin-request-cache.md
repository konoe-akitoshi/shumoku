---
'@shumoku/renderer': patch
'@shumoku/cli': patch
---

plugin-kit: `createRequestCache(ttlMs)` shares one upstream request among the calls of a burst and keeps a success for `ttlMs`. A request still in flight when `clear()` is called is not cached.
