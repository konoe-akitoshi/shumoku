---
'@shumoku/renderer': patch
'@shumoku/cli': patch
---

Trim non-core code from the bundled `@shumoku/core`: move test harnesses into `src/tests/`, separate sample fixtures into `@shumoku/core/fixtures` (excluded from `@shumoku/renderer`'s published pack), and extract Editor-only cable/plug UI helpers out of `models/standards.ts` into `@shumoku/editor`.
