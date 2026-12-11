---
'@shumoku/plugin-sdk': patch
---

On Node.js, `insecure: true` sends requests through the `undici` package's own `fetch`, with a dispatcher that follows `HTTP_PROXY`, `HTTPS_PROXY` and `NO_PROXY`. Node's built-in `fetch` bundles another major version of undici and rejected the package's `Agent` with `invalid onError method`, so every insecure request failed.
