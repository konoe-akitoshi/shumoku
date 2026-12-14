# @shumoku/plugin-sdk

## 0.1.2

### Patch Changes

- 85deaf1: On Node.js, `insecure: true` sends requests through the `undici` package's own `fetch`, with a dispatcher that follows `HTTP_PROXY`, `HTTPS_PROXY` and `NO_PROXY`. Node's built-in `fetch` bundles another major version of undici and rejected the package's `Agent` with `invalid onError method`, so every insecure request failed.
- 7b6eab6: Dependency updates: dompurify 3.5.0 and zod 4.6.7 in core, undici 6.29.1 in plugin-sdk.

## 0.1.1

### Patch Changes

- cbc429d: Update compatible runtime and build dependencies across published packages.
