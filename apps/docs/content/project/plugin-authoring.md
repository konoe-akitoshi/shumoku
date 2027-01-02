---
id: project-plugin-authoring
route: developers/plugin-authoring
locale: en
title: Plugin authoring
description: Build a data-source plugin for Shumoku Server.
kind: guide
audience: developer
---
# Authoring a data source plugin

A `DataSourcePlugin` is what connects shumoku to a monitoring or
inventory system (Zabbix, NetBox, Prometheus, Grafana, Aruba Instant
On, …). Plugins surface **hosts**, **metrics**, **alerts**, or
**topology** through a small set of TypeScript interfaces defined in
`@shumoku/plugin-sdk`. The UI and runtime do not know which plugins exist —
they only know the capability contracts.

This document is the contract reference for authors of bundled and
external plugins. "Bundled" vs "external" is a purely technical
distinction; which plugins ship with the open-source project and how
custom plugin development is handled commercially is described in the
[plugin policy](../../../../COMMERCIAL_SUPPORT.md#plugin-policy).

## Contents

- [Design principle](#design-principle)
- [Vocabulary: `type` vs `capabilities`](#vocabulary-type-vs-capabilities)
- [Capability interfaces](#capability-interfaces)
- [Lifecycle](#lifecycle)
- [Data shapes](#data-shapes)
- [Alert severity mapping](#alert-severity-mapping)
- [The three node-state axes](#the-three-node-state-axes)
- [`discoverMetrics` — passthrough by default](#discovermetrics--passthrough-by-default)
- [Native API passthrough (dev only)](#native-api-passthrough-dev-only)
- [Registration & self-description](#registration--self-description)
- [External plugins run in a sandbox](#external-plugins-run-in-a-sandbox)
- [Shared utilities](#shared-utilities--dont-re-implement-these)
- [What a topology plugin returns](#what-a-topology-plugin-returns)
- [Identity contract for topology plugins](#identity-contract-for-topology-plugins)
- [Security practices for unofficial APIs](#security-practices-for-unofficial-apis)
- [Don'ts](#donts)

---

## Design principle

> **`@shumoku/plugin-sdk` defines the display contract. Plugins conform to it.**

The types in `libs/@shumoku/plugin-sdk/src/plugin-types.ts` describe what
the UI consumes — `Host`, `HostItem`, `Alert`, `LinkMetrics`,
`DiscoveredMetric`, etc. Plugins translate their native vocabulary
into these shapes at the **plugin boundary** so the UI never has to
know whether it's looking at a Zabbix item or a Prometheus series.

Consequences:

- **Never enumerate plugin names in the SDK or core.** `Alert.source: string`,
  not `'zabbix' | 'prometheus' | …`. New plugins must not require
  edits to `@shumoku/plugin-sdk` or `@shumoku/core`.
- **Never push upstream vocabulary into the SDK.** If an upstream system
  says `"average"` and the rest of the world says `"medium"`, the
  plugin translates `"average" → "medium"` — not the other way.
- **Never branch on plugin type in the UI.** Render data-source config through
  the plugin's `configSchema` — the host has a single generic `SchemaForm` and
  no per-plugin form code. Render alerts through `AlertSeverity`; render hosts
  through `Host`. A vitest guard
  (`apps/server/api/src/plugins/host-branch-guard.test.ts`) fails the build if a
  `type === '<plugin>'` branch creeps into the config surfaces.

If you find yourself adding `if (plugin.type === 'foo')` in `@shumoku/plugin-sdk`,
`@shumoku/core`, or the web app, that's the signal something is wrong with the
contract, not with the UI.

---

## Vocabulary: `type` vs `capabilities`

The word **type** shows up in several unrelated places — keep them separate, or
you'll tie yourself in knots:

| You mean… | Where it lives | Example |
|---|---|---|
| **which plugin this is** — identity / discriminator | `registerDescriptor({ type })`, `dataSource.type` | `'zabbix'`, `'netbox'` |
| **what the plugin can do** — its roles, the chips shown in the UI | `capabilities` | `['metrics', 'hosts', 'alerts']` |
| **a config field's value type** — drives the form widget + validation | `PluginConfigProperty.type` | `'string'` `'number'` `'boolean'` `'object'` `'array'` |
| **a network device's kind** — topology model, nothing to do with plugins | `Node.type` | `'router'`, `'l2-switch'` |

So a plugin's **`type` is its name, not its role**. The role-ish thing you might
expect `type` to mean — the *Topology / Hosts / Metrics / Alerts* tags — is
`capabilities`. And the `type` inside a `configSchema` property
(`{ type: 'string' }`) is a value type: a different axis again, living one level
down from the plugin's own `type`.

---

## Capability interfaces

A plugin implements `DataSourcePlugin` plus zero or more capability
mixins. The mixins advertise what the plugin can do; the runtime asks
each plugin for its declared capabilities and routes calls
accordingly.

| Mixin              | Purpose                                                | Methods                              |
|--------------------|--------------------------------------------------------|--------------------------------------|
| `TopologyCapable`  | Provide `OriginNetwork[]` (`{ origin, source }` per fact origin) | `fetchTopology`, `watchTopology?`    |
| `HostsCapable`     | List the monitored hosts so the mapping UI can choose  | `getHosts`, `getHostItems?`, `getInterfaceNeighbors?`, `searchHosts?`, `discoverMetrics?` |
| `MetricsCapable`   | Poll current metrics for mapped nodes/links            | `pollMetrics`, `subscribeMetrics?`   |
| `AlertsCapable`    | Surface active/resolved alerts                         | `getAlerts`                          |
| `NativeApiCapable` | Dev-only raw API passthrough for debugging             | `nativeApi(method, params)`          |

`capabilities` on the plugin instance is the **advertised** set:

```ts
readonly capabilities: readonly DataSourceCapability[] = ['hosts', 'metrics', 'alerts']
```

Type guards (`hasMetricsCapability(plugin)`, etc.) gate dispatch in
the server, so capabilities and the implemented methods must agree.

`NativeApiCapable` is intentionally **off** the advertised
capability list — it's a duck-typed escape hatch (`hasNativeApi`)
that the server only exposes when `NODE_ENV=development`.

---

## Lifecycle

```ts
class MyPlugin implements DataSourcePlugin, MetricsCapable {
  readonly type = 'my-plugin'
  readonly displayName = 'My Plugin'
  readonly capabilities = ['metrics'] as const

  initialize(config: unknown): void {
    // Validate and store config. Throw on missing required fields —
    // the server logs and surfaces the error in the data-source UI.
    const c = config as Partial<MyPluginConfig>
    if (!c.url) throw new Error('`url` is required')
    this.config = c as MyPluginConfig
  }

  async testConnection(): Promise<ConnectionResult> {
    // Cheap end-to-end check (≤1 HTTP call). Used by the "Test
    // connection" button in the data-source UI. Return `warnings`
    // for non-fatal concerns (insecure HTTP, unofficial API).
  }

  dispose(): void {
    // Optional. Free resources (timers, websockets, caches).
  }
}
```

`initialize()` is called once after construction. The plugin keeps
its config for the lifetime of the instance. Server code may swap
instances when a data source's config changes — implement `dispose`
if you hold long-lived resources.

---

## Data shapes

### `Host`

What the mapping UI lists as candidates for a topology node.

```ts
interface Host {
  id: string            // stable upstream id (serial, hostid, instance)
  name: string          // canonical name for matching
  displayName?: string  // operator-assigned label, if different
  status?: 'up' | 'down' | 'unknown'
  ip?: string
  identity?: Identity   // neutral device keys for deterministic auto-mapping
}
```

Pick `id` from the **most stable** upstream identifier. For Aruba
we use serial number; for Zabbix the `hostid`; for Prometheus the
`instance` label. Renames in the upstream system shouldn't change
`id`.

**Populate `identity`.** Node auto-mapping (the mapping UI's "Auto-map")
matches a topology node to a host by a shared key first — the host's `mgmtIp`
against the node's `address`, `chassisId` / `sysName` / `mac` against the
node's own, `vendorIds` against the source's — in priority order
`address > chassisId > sysName > mac > vendorId` — and only falls back to fuzzy
name matching when no key is shared. A host with no
`identity` can therefore *only* be name-matched, which fails whenever the
monitoring system names a host by IP or hostname while the topology names
it by device name (the common NetBox × Prometheus/SNMP case). Fill it via
`buildIdentity(parts)` at the plugin boundary — translate your upstream's
addressing into core's neutral keys and never leak plugin vocabulary in:

- **`mgmtIp`** — the management/primary IP (Zabbix management interface,
  NetBox `primary_ip`, a Prometheus SNMP target's `instance` IP, Aruba
  `ipAddress`). The strongest key; usually enough on its own.
- **`sysName`** — the device's *self-reported* name (see the semantic
  rules under [Identity contract](#identity-contract-for-topology-plugins)).
  A Prometheus exporter `instance` hostname works; an operator-editable
  display name (Aruba `name`) does **not** — that is a `displayName`, not a
  `sysName`.
- **`mac` / `chassisId`** — device MAC / LLDP chassis id when the upstream
  reports one (Aruba `macAddress`). Pass whatever spelling the upstream uses:
  `buildIdentity` canonicalises MAC-shaped values to lowercase, colon-separated
  form, so `50-04-01-01-D5-50`, `CC:D8:1F:9F:D4:AB`, and `ccd8.1f9f.d4ab` all
  land on the key an SNMP walk of the same device would produce. Do **not**
  pre-format them yourself. A `chassisId` that is not twelve hex digits once
  separators are stripped (LLDP also permits names and network addresses) is
  stored exactly as reported.
- **`vendorIds`** — source-local strong ids (`{ 'aruba-serial': … }`,
  `{ 'netbox-device-id': … }`); strong *within* your source, never matched
  across sources.

`buildIdentity` drops empty parts and returns `undefined` when nothing
identifying was supplied, so spread it conditionally:
`...(identity ? { identity } : {})`.

### `HostItem`

Per-host *interfaces* the link-mapping UI offers. Two items per
physical port (one `in`, one `out`) is the convention — that
matches Zabbix's `net.if.in[*]` / `net.if.out[*]` split and lets
plugins with a single bidirectional reading (Aruba, SNMP
`portDataTraffic`) expand transparently.

```ts
interface HostItem {
  id: string
  hostId: string
  name: string           // human label
  key: string            // upstream key (used by pollMetrics)
  lastValue?: string
  unit?: string
  interfaceName?: string // "Gi1/0/1" — used by auto-mapping
  direction?: 'in' | 'out'
}
```

### `MetricsData` / `NodeMetrics` / `LinkMetrics`

The shape `pollMetrics` returns. One entry per mapped node/link.

```ts
interface MetricsData {
  nodes: Record<string, NodeMetrics>
  links: Record<string, LinkMetrics>
  timestamp: number
  warnings?: string[]
}

interface NodeMetrics {
  status: 'up' | 'down' | 'unknown' | 'warning' | 'degraded'
  monitoring?: 'healthy' | 'degraded' | 'failing' | 'pending' | 'paused'
  monitoringError?: string
  cpu?: number
  memory?: number
  lastSeen?: number
}

interface LinkMetrics {
  status: 'up' | 'down' | 'unknown' | 'warning' | 'degraded'
  utilization?: number     // legacy: max of in/out
  inUtilization?: number   // 0–100
  outUtilization?: number
  inBps?: number
  outBps?: number
}
```

Each plugin returns only its own observation. When several attached sources
bind the same node or link, the server retains every source observation and
derives an order-independent display projection. It does not choose a winning
source. Complementary fields are combined, repeated numeric measurements use a
consensus median, and monitoring-path failures reduce redundancy without
erasing a healthy device observation from another source. The aggregated
`NodeMetrics.observations` / `LinkMetrics.observations` and
`NodeMetrics.redundancy` fields are server-owned; plugins must not populate
them.

Plugins that report only a percentage (legacy Zabbix items) can
leave `inBps` / `outBps` undefined; renderers will animate by
utilization instead. Plugins that report only bps should compute
utilization from the link's bandwidth (`linkMapping.bandwidth ??
link.bandwidth`) at the boundary so the renderer doesn't have to
care.

### `Alert`

```ts
interface Alert {
  id: string
  severity: AlertSeverity          // see mapping below
  title: string
  description?: string
  host?: string
  hostId?: string
  nodeId?: string
  startTime: number                // unix ms
  endTime?: number
  status: 'active' | 'resolved'
  source: string                   // your plugin's `type`
  receivedAt?: number
  url?: string                     // back to upstream UI
  labels?: Record<string, string>
}
```

#### The alerts contract

The Server collects every alert source itself, once per interval, and keeps each alert's state
(when it started, when it resolved); every screen reads what it collected. It asks
`getAlerts({ activeOnly: true })` and reads an open alert **missing** from a successful answer
as resolved. So:

- **Return every alert open at the source, or throw.** Never an empty or partial list when the
  upstream cannot be reached, the plugin is not initialised, or a page cap was hit: that would
  resolve every alert left out. A thrown error freezes the source's alerts and shows
  "not updating" instead.
- **`id` names one occurrence**: unchanged while it is open, unique within the source. The same
  id open again after it resolved is a new occurrence.
- `startTime` is finite (unix ms) and `status` is `active` or `resolved`.

`validateAlertsContract(alerts)` / `meetsAlertsContract(result)` from
`@shumoku/plugin-sdk` check the shape of an answer; the Server rejects an answer that
fails it (as a failed poll). Test that a failed request throws.

---

## Alert severity mapping

Shumoku uses a neutral CVSS-style scale, ordered low → high:

```
ok  <  info  <  low  <  medium  <  high  <  critical
```

Plugins translate their upstream vocabulary at the boundary. Common
mappings:

| Upstream               | Token       | → shumoku  |
|------------------------|-------------|------------|
| Zabbix priority 0–1    | not-classified / information | `info`     |
| Zabbix priority 2      | warning     | `low`      |
| Zabbix priority 3      | average     | `medium`   |
| Zabbix priority 4      | high        | `high`     |
| Zabbix priority 5      | disaster    | `critical` |
| Prometheus / Alertmanager | `critical` | `critical` |
| Prometheus / Alertmanager | `warning`  | `low`      |
| Prometheus / Alertmanager | `info`     | `info`     |
| Aruba Instant On       | `MAJOR`     | `high`     |
| Aruba Instant On       | `MINOR`     | `low`      |
| (generic)              | `error` / `major` | `high`     |
| (generic)              | `medium` / `moderate` | `medium`   |
| (generic)              | `none` / `ok` | `ok`       |

For **Alertmanager-style** `severity` labels, don't copy the table — call
`mapAlertmanagerSeverity(label)` from `@shumoku/plugin-sdk` (it implements
the Prometheus/Alertmanager rows above), and rank/compare with `severityRank` /
`severityAtLeast`. **Native** vocabularies (Zabbix priorities, Aruba tokens) you
still map locally with a small table like this one — that translation is the
plugin's job, at its boundary.

The mapping is **position-preserving** against the pre-refactor
Zabbix-flavored scale — plugins that used to emit `'disaster'` now
emit `'critical'`, plugins that used to emit `'average'` now emit
`'medium'`, etc.

---

## The three node-state axes

When a plugin reports a node's state, three orthogonal concepts are
in play. Keep them separate; conflating them is a regression we've
hit multiple times.

| Axis             | Field                       | Question answered             |
|------------------|-----------------------------|-------------------------------|
| **Mapping**      | (presence of host mapping)  | "Is this topology node bound to an upstream host?" |
| **Device**      | `NodeMetrics.status`        | "Is the device itself up/down?" |
| **Monitoring** | `NodeMetrics.monitoring`    | "Is our monitoring path healthy?" |

A reachable agent on a powered-off device → `status: 'down'`,
`monitoring: 'healthy'`. A working device behind a flapping SNMP
collector → `status: 'unknown'`, `monitoring: 'failing'`. Don't
collapse them — the UI renders them separately. With redundant monitoring,
one healthy path plus one failing path aggregates to device `status: 'up'` and
`monitoring: 'degraded'`, while retaining both source observations.

---

## `discoverMetrics` — passthrough by default

`HostsCapable.discoverMetrics(hostId)` powers the "All metrics"
debug panel in the node-detail modal. Its purpose is **to show
exactly what the upstream system returned** so an operator can pick
the right item to map.

This is a **passthrough dump**, not a curated report. Three
implications:

1. Don't hand-enumerate fields. If you do, you'll forget some, and
   the operator can't tell the difference between "we don't get
   that field" and "the plugin forgot it." Use the existing
   `flattenObject` pattern in `libs/plugins/aruba-instant-on/src/plugin.ts`
   as a template — it walks the upstream record and emits one
   `DiscoveredMetric` per primitive leaf.

2. `DiscoveredMetric.value` is `number | string | boolean`.
   Categorical attributes (model strings, health tokens, IP
   addresses) flow through unchanged. The UI renders them as text.

3. Plugin-specific metadata (Prometheus's `counter`/`gauge` type,
   Zabbix's `value_type`, SNMP's OID) goes in `labels` with an `__`
   prefix:

   ```ts
   labels['__type'] = 'counter'         // Prometheus
   labels['__value_type'] = 'numeric_unsigned'  // Zabbix
   ```

   The SDK doesn't bless a "metric type" vocabulary. The `__` prefix
   signals "metadata about the metric itself, not a sub-dimension."

---

## Native API passthrough (dev only)

For plugins backed by undocumented or rapidly-changing APIs (Aruba
Instant On is the canonical example), implement
`NativeApiCapable.nativeApi(method, params)` so developers can poke
the upstream system directly through the debug UI.

```ts
async nativeApi(method: string, params: Record<string, unknown>): Promise<unknown> {
  // `method` is plugin-defined. For REST plugins, treat it as the
  // path; for JSON-RPC plugins, treat it as the method name.
  // Return the raw upstream response unchanged — the caller is a
  // developer who wants to see what the API actually said.
}
```

The server only exposes this when `NODE_ENV=development`. Do not
gate on a config flag — the env check is the single source of truth.
See PR #260 for the pattern.

---

## Registration & self-description

A plugin **describes itself**: type, display name, capabilities, and a
`configSchema` the host renders its config form from. There is no per-plugin
form code in the host — bundled and external plugins reach the UI through the
same descriptor, so **adding a data source type requires zero host edits**.

**Bundled plugins** ship in `libs/plugins/<name>/` and self-register on startup
via `apps/server/api/src/plugins/index.ts`. Each plugin's `index.ts` exports a
`register` function that calls `registerDescriptor`:

```ts
import type { PluginConfigSchema, PluginRegistryInterface } from '@shumoku/plugin-sdk'

const configSchema: PluginConfigSchema = {
  type: 'object',
  required: ['url', 'token'],
  properties: {
    url: { type: 'string', format: 'uri', title: 'URL', placeholder: 'https://example.com' },
    token: { type: 'string', format: 'password', title: 'API token' },
    pollInterval: {
      type: 'number',
      title: 'Polling interval',
      default: 60000,
      oneOf: [
        { const: 30000, title: '30 seconds' },
        { const: 60000, title: '1 minute' },
      ],
    },
  },
}

export function register(registry: PluginRegistryInterface): void {
  registry.registerDescriptor(
    { type: 'my-plugin', displayName: 'My Plugin', capabilities: ['metrics'], configSchema },
    (config) => {
      const plugin = new MyPlugin()
      plugin.initialize(config)
      return plugin
    },
  )
}
```

The legacy 4-arg `register(type, displayName, capabilities, factory)` still
works (no schema) for back-compat, but new plugins use `registerDescriptor`.

**External plugins** ship a `plugin.json` manifest (same `configSchema` shape)
plus a single-file JS bundle, loaded at runtime via the plugins UI. They run
in a sandbox, not in the Server process — see
[External plugins run in a sandbox](#external-plugins-run-in-a-sandbox) for
what that means for your code. External plugins must use `registerDescriptor`;
the legacy `register(...)` form is rejected there.

When installing, the Server checks the package before it touches the plugins
directory: the manifest `id` must be lowercase letters, digits and hyphens (up
to 64 characters, e.g. `my-plugin`) because it becomes the install directory
name; `entry` and every file in the archive must stay inside the plugin
directory; and symbolic links in a tar.gz or git repository are not copied.
The `type` your bundle passes to `registerDescriptor` must equal the manifest
`id`, and it can't be a bundled plugin's type; otherwise the plugin fails to
load.

**Capability verification.** At first instantiation the registry asserts that
every advertised capability has its required method (`topology→fetchTopology`,
`hosts→getHosts`, `metrics→pollMetrics`, `alerts→getAlerts`, `autoscan→scan`).
A plugin that advertises a capability it doesn't implement fails fast in dev.

### `configSchema` — what the host can render

`SchemaForm` renders these `PluginConfigProperty` shapes (so cover your config
with them and the form is automatic):

- `string` + `format: 'uri' | 'password' | 'email'` → URL / masked / email input;
  `placeholder`, `warning` (red note), `help`, `docUrl`.
- `number` with `minimum`/`maximum`/`step`, or `oneOf: {const,title}[]` for a
  labelled dropdown (also works on `string`). Prefer `oneOf` over `enum` (`enum`
  has no labels).
- `boolean` → checkbox.
- `array` (`items: { type: 'string' }`) → tag input; add `optionsSource: '<key>'`
  for dynamic candidates (below) and `freeSolo: true` to allow hand-typed values.
- `object` with nested `properties` (+ `required`) → a sub-group (e.g. Prometheus
  `customMetrics`). Optional objects whose children are all empty are dropped on save.
- Conditionals: `visibleWhen: { field, equals }` shows the field only when a
  sibling matches; `requiredWhen` makes it required only then.
- `serverSupplied: true` marks a schema field the host fills at construction,
  hidden from the form — use it for a config value you still want validated and
  documented in the schema. A plugin's *instance id* is **not** such a field: it
  is kept out of `configSchema` entirely and read from `config` at runtime (see
  network-scan), so don't model `instanceId` with `serverSupplied`.

Config is validated by `@shumoku/plugin-sdk`'s `validateAgainstSchema` — the
**same** function on the API (400 on invalid) and (optionally) the web — so
describe/validate/render all derive from one schema.

### Dynamic candidates & derived info (optional)

- **`getConfigOptions(key, currentConfig): Promise<{value,label}[]>`** — supply
  candidates for an `optionsSource` field (e.g. NetBox sites/tags/roles). Needs a
  live connection; the host disables the field until connection config is filled
  and falls back to free entry on failure (never treats "no candidates" as broken).
- **`getConnectionInfo(config, ctx): {label,value,copyable?}[]`** — derived,
  display-only info that is *not* a config input (e.g. a webhook URL built from
  `ctx.serverOrigin` + `ctx.dataSourceId`). Detected by `hasConnectionInfo`.
- **`optionsSchema`** — a second `PluginConfigSchema` for per-use settings (e.g.
  topology `groupBy` / filters), rendered on the topology Sources page.

---

## External plugins run in a sandbox

An external plugin's code never runs in the Server process. Each **data
source** gets its own QuickJS VM: its own memory, its own module-level state,
its own network allowance. Every argument and return value crosses the
boundary as JSON. Bundled plugins (`libs/plugins/`) are not sandboxed.

### Packaging: one ESM file, no imports

The VM has no module loader — any `import` (static or dynamic) fails with
`Cannot import "…": a sandboxed plugin must be a single-file ESM bundle`.
Bundle your plugin and its dependencies into one file:

```bash
npx rolldown src/index.ts --platform browser --format esm --external undici --file index.mjs
```

- `--platform browser`: keeps dependencies on their browser-compatible entry
  points so Node built-ins (such as `node:crypto`) are not pulled into the
  sandbox bundle.
- `--external undici`: `@shumoku/plugin-sdk/http`'s `insecure: true` option
  lazily imports `undici`; bundling it drags in Node internals. It is left
  external, which means **`insecure: true` (self-signed TLS) is not available in
  the sandbox** — using it fails with `Cannot import "undici"`.

The bundle must export `register(registry)` and call
`registry.registerDescriptor(descriptor, factory)` from it.
`apps/server/examples/sample-plugin/index.mjs` imports nothing and is the minimal example.

### What the plugin can use

| Available | Not available |
|---|---|
| `fetch` (restricted — see below), `setTimeout`/`clearTimeout`, `queueMicrotask` | `process`, `require`, `Bun`, environment variables, the filesystem |
| `console.log`/`error`/`warn`/`info`/`assert` (forwarded to the Server log, prefixed `[Plugin sandbox]`) | `crypto` (no Web Crypto, no `getRandomValues`), `structuredClone` |
| `URL`, `URLSearchParams` (incl. `url.searchParams` and record/pair init), `Headers`, `TextEncoder`/`TextDecoder`, `atob`/`btoa` | `setInterval`, `Request`/`Response` constructors, `WebAssembly` |
| `AbortController`/`AbortSignal` (aborting cancels the host request), `Buffer` | Methods that return a callback (`watchTopology`, `subscribe*`): functions can't cross the JSON boundary |

`fetch` returns a minimal response: `ok`, `status`, `statusText`,
`headers.get()`, `json()`, `text()`. The body is read in full before it
reaches the plugin.

### Network: only where the config points

`fetch` is relayed by the Server, which only allows the **origins of your
`configSchema` fields marked `format: 'uri'`**, as configured for that data
source. So declare every upstream URL as a `format: 'uri'` field — a URL in a
plain string field, or hard-coded in the bundle, is refused.

- Only `http:` and `https:`.
- Redirects are followed by the Server one hop at a time, and every hop is
  checked against the same allowance (at most 5 hops).
- Each request times out after 30 s; a response body over 10 MB is refused.

A refused request rejects in the plugin with `Sandbox net policy denied fetch to <url>`.

### Limits

| Limit | Default | Operator setting | When exceeded |
|---|---|---|---|
| Memory per data source | 64 MB | `SHUMOKU_PLUGIN_MEMORY_MB` (16–1024) | Allocations fail with `out of memory`; the VM stays usable and other data sources are unaffected |
| One continuous stretch of plugin code | 200 ms (2 s for the bundle's top level and `register()`) | — (fixed) | Interrupted; waiting on `fetch` or a timer does not count |
| One async method call, start to settle | 60 s | `SHUMOKU_PLUGIN_CALL_TIMEOUT_SEC` (1–600) | Rejected with `<type>.<method>() did not settle within 60000ms` |

Automatic GC starts once the heap reaches half the memory limit
(`SHUMOKU_PLUGIN_GC_THRESHOLD_PERCENT`, 10–90). QuickJS fails an allocation
over the limit instead of collecting and retrying, so keep cyclic garbage
low in a single call if you work close to the limit.

### Debugging

There is no switch to run an external plugin outside the sandbox. Debug your
plugin class with ordinary unit tests outside the Server; inside it, `console`
output reaches the Server log. If your plugin needs something the sandbox
lacks, ask for it to be added to the sandbox rather than working around it.

---

## Shared utilities — don't re-implement these

The audit that motivated this contract found every plugin had re-rolled the same
HTTP/severity/flatten logic and drifted. Use the shared helpers; keep only your
*mapping tables* and upstream-specific glue.

**`@shumoku/plugin-sdk`** (pure, browser-safe):

- Plugin capability interfaces (`DataSourcePlugin`, `TopologyCapable`,
  `HostsCapable`, `MetricsCapable`, `AlertsCapable`, `OriginNetwork`, …) and
  observation model types (`SourceNetwork`, `ObservationLayer`, `Identity`,
  `Provenance`, …).
- `mapAlertmanagerSeverity(label)` + `severityRank` / `severityAtLeast` — the
  Alertmanager-dialect → `AlertSeverity` mapping and the neutral ordering.
- `parseAlertmanagerAlerts(raw, { source, query, now })` — one parser for the
  `/api/v2/alerts` shape (filters by active/timeRange/minSeverity).
- `flattenObject(obj, prefix)` — the generic "All metrics" passthrough dump.
- `deviceAttributes({ address, chassisId, sysName, mac })` + `vendorIdsOf(ids)` —
  topology/autoscan plugins write what identifies a device on the configuration
  node (spread `deviceAttributes` onto it; empties dropped, MACs canonicalised)
  and their own ids in the node's observation `vendorIds`, so the resolver can
  cluster the same device across rescans and sources. `buildIdentity(parts)` builds
  the `Identity` a hosts / metrics source reports for a host or an interface.
- `mapWithConcurrency(items, limit, fn)` — bounded parallelism (don't open
  hundreds of sockets with `Promise.all`, don't poll serially).
- `validateAgainstSchema(schema, value)` — config/options validation.

**`@shumoku/plugin-sdk/http`** (Node runtime — HTTP, not browser-safe):

- `createHttpClient({ baseUrl, auth, timeoutMs, insecure })` — auth strategies
  (Bearer/Token/Basic), per-request timeout, typed `HttpError` on non-2xx,
  `insecure` TLS that works on **both** Bun and Node, and credentials never
  logged. Don't hand-roll `fetch`.
- `paginate(firstPath, fetchPage)` — follow a cursor `next` to exhaustion (don't
  stop at page 1).

---

## What a topology plugin returns

`fetchTopology()` returns `OriginNetwork[]` (`{ origin: PluginOrigin; source: SourceNetwork }[]`,
where `PluginOrigin` is `'recorded' | 'selfReported' | 'neighborReported'`), and an
autoscan `Snapshot.source` is a `SourceNetwork`:
the network in the configuration's shape (`inputModel.Network`, the shape the
YAML has: nodes with their ports and the attributes they are recognized by,
links with their plugs and cables, groups), with what the source says beyond the
configuration kept beside it, keyed by the network's ids. Build it directly;
don't build a `NetworkGraph` and convert it.

```ts
const source: SourceNetwork = {
  network: {
    groups: [{ id: 'site-a', label: 'Site A' }],
    nodes: [
      {
        id: 'sw1',
        label: 'SW1',
        type: 'l2-switch',
        product: 'cisco/c9300',
        group: 'site-a',
        // What identifies the device: deviceAttributes({ address, sysName, chassisId, mac })
        address: '192.0.2.1',
        sysName: 'sw1',
        ports: [
          {
            name: 'Gi1/0/1',
            interfaceName: 'GigabitEthernet1/0/1',
            speed: '1G',
            mac: 'cc:d8:1f:9f:d4:ab',
          },
        ],
      },
    ],
    links: [
      {
        id: 'sw1:gi1-sw2:gi1',
        endpoints: [{ node: 'sw1', port: 'Gi1/0/1' }, { node: 'sw2', port: 'Gi1/0/1' }],
        speed: rateFromBps(1e9), // '1G'
      },
    ],
  },
  observation: {
    nodes: {
      sw1: {
        vendorIds: { 'my-source-device-id': '42' },
        provenance: { source: instanceId, observedAt },
        ports: { 'Gi1/0/1': { ifIndex: 10001 } },
      },
    },
    links: { 'sw1:gi1-sw2:gi1': { provenance: { source: instanceId, observedAt } } },
  },
  drawing: { nodes: { sw1: { icon: 'https://…' } } },
}
```

- **network** — what the device *is*: id, label, `type`, `product`
  (`maker/model`, `?` for an unknown maker), `group`, what it is recognized by
  (`address`, `sysName`, `chassisId`, `mac`), its `ports` (each named as the
  device calls it — the name IS the interface name — with what is known of it:
  `interfaceName`, `speed`, `role`, `connectors`, `mac`, `notes`), links with
  `speed` and their ends' `plug`. A port known only by its MAC is a port named
  by that MAC.
- **observation** — what the source says beyond the configuration: its own ids
  for the node (`vendorIds`), `provenance`, `attachments`, `metadata`, and per
  port (keyed by the port name the link ends use) the agent's `ifIndex`.
- **drawing** — what the source knows about drawing it, such as an icon.

The server merges it with `resolveNetwork` and draws the merged model with
`toNetworkGraph`; the drawn graph carries nothing of the observation.

---

## Identity contract for topology plugins

What a device is recognized by is configuration: a node's `address`,
`chassisId`, `sysName` and `mac`, a port's name and `mac`. These feed the merge
(`resolveNetwork`) and the Server's **entity registry** at ingest
(`adopt-or-mint`), the single correlation judge deciding whether two
observations — across rescans *and across sources* — are the same physical
device. A source's own id for a node (`observation.vendorIds`) is a key too,
strong within that source. Wrong or polluted keys don't fail loudly; they mint
duplicate entities, which surface as duplicate nodes in the diagram.

**Structural rules** — machine-checked by
`validateTopologyIdentityContract(source)` from `@shumoku/plugin-sdk`;
add a test that runs it over your `fetchTopology()` fixture output (see the
zabbix / netbox test suites):

- Every node carries **at least one** of `address`, `chassisId`, `sysName`,
  `mac` on the node (write them with `deviceAttributes(...)`), or a non-empty
  `vendorIds` entry in its observation.
- Every port — written on the node, named by a link end or described in the
  observation — has a non-empty name: the name is the interface name, and is
  what the port is recognized by. A port's `mac` goes on the configuration
  port; an agent's `ifIndex` is the source's own numbering and goes in the
  port's observation (`ports[name].ifIndex`), never on the configuration.

**Semantic rules** — not machine-checkable, and where real correlation
bugs come from:

- **`sysName` must be the device's *self-reported* sysname** (SNMP
  `sysName.0`, LLDP system-name TLV, inventory collected from the device) —
  never an operator-facing display string. Display strings belong in
  `label`. Real incident: the zabbix plugin used `host.name` (visible
  name, `"acc-main-1f-01 - Access Switch"`) as `sysName`; the device's
  LLDP-announced sysname (`"acc-main-1f-01"`) then failed to correlate
  and every switch grew a duplicate stub node (#581).
- **A self-reported name is still not a key if it isn't unique.** Some
  firmware answers the system-name query with the *model*: Huawei's NCE
  reports every switch of one family as `IS230-10TP-AC(V1)`, so a tenant's
  sixteen switches shared a single "sysName" — genuinely self-reported, and
  still worthless as a key, since matching on it collapses all sixteen into
  one entity. Count your `sysName` values across the graph before trusting
  them; where one repeats, do not write it as `sysName` (keep it as `label`)
  and fall back to a key that does distinguish, such as the chassis MAC.
- **`chassisId`** is the LLDP chassis id as reported — don't synthesize one.
- **`vendorIds`** is for source-local strong keys (`'netbox-device-id'`,
  `'zabbix-hostid'`): strong *within* your source, never matched across
  sources.
- If your source lets operators rename things freely, assume every
  human-editable field is polluted and prefer machine-reported values.

---

## Security practices for unofficial APIs

When the upstream API is undocumented or unsupported (Instant On,
scraped portals, etc.), follow the patterns established in
`libs/plugins/aruba-instant-on/src/auth.ts`:

- **Hard-code endpoint URLs.** No `config.url` overrides for
  upstream hosts — that's a credential-exfiltration vector if a
  hostile operator points the plugin at their own server.
- **HTTPS only.** Reject `http://` at parse time.
- **Never log credentials or tokens.** Not in error messages, not
  in debug output, not in the native API response.
- **In-memory token cache.** Refresh on 401, never persist to disk.
- **Loud failure on auth flow regressions.** If the upstream
  changes the auth response shape, fail with a clear error rather
  than silently downgrading — these APIs break without notice and
  silent degradation hides the cause.
- **Document the warranty.** Surface a `ConnectionResult.warnings`
  entry explaining the API is unofficial. The data-source UI
  displays them.

---

## Don'ts

- **Don't widen `Alert.source` to include your plugin name as a
  literal.** It's already `string`. The plugin emits its `type`.
- **Don't add your plugin's name to any union type in `@shumoku/plugin-sdk`,
  `@shumoku/core`, or `apps/server/web/`.** If something requires this, it's a
  contract bug — file an issue rather than working around it.
- **Don't bypass the capability mixins.** If your plugin has a
  capability not in the list (e.g. config validation, schema
  introspection), don't bolt it onto `DataSourcePlugin` as an
  optional method — propose a new mixin in `plugin-types.ts`.
- **Don't translate to shumoku vocab inside `pollMetrics` only.**
  Centralize upstream-vocab → core-vocab translation in helpers
  (`mapSeverity`, `classifyDeviceStatus`) at the **boundary** of
  the plugin, so the rest of the plugin code reads in core's
  vocabulary.
- **Don't emit zeros for missing data.** A `LinkMetrics` with
  `status: 'unknown'` and no `inBps`/`outBps` is better than
  `status: 'up'` with `inBps: 0` — the second pretends to know
  something. The renderer treats `unknown` as "no data".

---

## Reference plugins

When in doubt, read the existing bundled plugins — they're each
opinionated about a different upstream shape:

| Plugin                            | Demonstrates                                                  |
|-----------------------------------|---------------------------------------------------------------|
| `libs/plugins/zabbix/`            | JSON-RPC auth, paginated item polling, severity translation   |
| `libs/plugins/netbox/`            | REST + token, topology generation, site/tag filtering         |
| `libs/plugins/prometheus/`        | Range queries, Alertmanager severity mapping, host discovery  |
| `libs/plugins/grafana/`           | Webhook receiver, in-memory alert state                       |
| `libs/plugins/aruba-instant-on/`  | OAuth2+PKCE auth, single inventory call feeding multiple capabilities, passthrough `discoverMetrics`, dev-only `nativeApi` |
