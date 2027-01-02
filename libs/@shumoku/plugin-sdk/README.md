# @shumoku/plugin-sdk

Shared SDK for [Shumoku](https://github.com/konoe-akitoshi/shumoku) data-source plugins.

It exposes two entry points so browser code (such as the Server Web UI) and sandboxed plugins can import contracts and pure helpers without pulling in Node-only HTTP/TLS code:

- **`@shumoku/plugin-sdk`** (browser & Node safe): plugin capability interfaces (`DataSourcePlugin`, `TopologyCapable`, `HostsCapable`, `MetricsCapable`, `AlertsCapable`, `Origin`, `PluginOrigin`, `OriginNetwork`, …), pure plugin-kit helpers (`mapAlertmanagerSeverity`, `parseAlertmanagerAlerts`, `flattenObject`, `deviceAttributes`, `vendorIdsOf`, `buildIdentity`, `mapWithConcurrency`, `validateAgainstSchema`, `validateTopologyIdentityContract`, `createRequestCache`, …), identity helpers (`nodeIdentityKeys`, `portIdentityKeys`, `nodeIdentityQuality`, `portIdentityQuality`), and shared observation model types (`SourceNetwork`, `ObservationLayer`, `Identity`, `Provenance`, `RegionIdentity`, `ScopeFilter`, `NodeExclusion`, `sourceToGraph`).
- **`@shumoku/plugin-sdk/http`** (Node-only): `HttpClient`, `createHttpClient`, `HttpError`, `paginate`, and `AuthStrategy` (with auth strategies and self-signed TLS support via `undici`).

## Install

This package is private to the workspace and is not published to npm. The bundled plugins build against it directly.

## Quick start

```typescript
import { mapAlertmanagerSeverity, type OriginNetwork } from '@shumoku/plugin-sdk'
import { HttpClient, paginate } from '@shumoku/plugin-sdk/http'

const client = new HttpClient({
  baseUrl: 'https://netbox.example.com',
  auth: { type: 'token', token: process.env.NETBOX_TOKEN ?? '' }, // NetBox's scheme is `Token`
  insecure: false, // set true only for trusted self-signed upstreams
})

// Single request — returns a standard Response
const res = await client.request('/api/dcim/sites/', { query: { limit: 50 } })
const { results } = await res.json()

// Follow `next` links to the end
const devices = await paginate('/api/dcim/devices/?limit=100', async (path) => {
  const r = await client.request(path)
  const body = await r.json()
  return { items: body.results, next: body.next }
})
```

## HTTP API (`@shumoku/plugin-sdk/http`)

- **`HttpClient`** — `new HttpClient(options)` with `request(path, opts?) → Promise<Response>`. Options: `baseUrl`, `auth`, `timeoutMs` (default 10000), `insecure`, `defaultHeaders`, `debug`, `fetchImpl`. Request options: `method`, `query`, `headers`, `body` (non-string is JSON-encoded), `timeoutMs`, `signal`.
- **`AuthStrategy`** — `{ type: 'none' }`, `{ type: 'bearer', token }`, `{ type: 'token', token, scheme? }`, `{ type: 'basic', username, password }`.
- **`HttpError`** — thrown on non-2xx; carries `status`, `url`, `bodyText`.
- **`paginate(firstPath, fetchPage, options?)`** — walks `next` cursors, accumulating `items`. `options.maxPages` defaults to 1000 (`onTruncated` fires if hit).

See [Plugin Authoring](../../../apps/docs/content/project/plugin-authoring.md) and the bundled plugins in [`libs/plugins`](../../plugins) for real usage.

## License

AGPL-3.0-only. For commercial licensing, contact contact@shumoku.dev.
