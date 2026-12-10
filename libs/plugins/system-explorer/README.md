# System Explorer plugin

A **bundled** Shumoku data source plugin that brings the public
[system_explorer](https://github.com/) samples into Shumoku. Each sample is an
authored network topology plus one or more **declarative protocol scenarios** —
step-by-step walkthroughs that show packets flowing across the diagram.

It is deliberately thin so it does not drift when Shumoku updates:

- It depends only on `@shumoku/core` (for `readNetworkModel` + the plugin
  contract) and `js-yaml`.
- It does **not** depend on the Shumoku renderer or the system_explorer packet
  builder. The plugin ships the *declarative* scenario data; the standalone
  viewer builds the actual packet bytes.

## Capabilities

| capability | status | what it does |
|---|---|---|
| `topology` | known | `fetchTopology()` returns the authored `SourceNetwork` for the configured `sample`. Renders as an ordinary topology layer. |
| `scenario` | open | Declared so the plugin self-documents. Shumoku skips unknown capabilities (`missingCapabilityMethods`), so this is safe. Consumers reach the data via the documented methods below or `nativeApi`. |

## Config

| field | type | meaning |
|---|---|---|
| `sample` | string | Which sample `fetchTopology()` returns (default: first). |
| `viewerUrl` | uri | Base URL of a deployed standalone system_explorer (hash-routed SPA) — hand this to the **Embed** dashboard widget to show the animated walkthrough inside a Shumoku dashboard. |
| `dataUrl` | uri | Published flow data base URL (e.g. `https://<pages>/hop-common-manual/explorer/data`). When set, the plugin fetches `manifest.json` + the referenced topology/scenario YAML from there instead of the bundled snapshot. Fetched once and cached per plugin instance. |

Bundled samples: `ra`, `ipsec`, `tailscale`, `kerberos`, `bgp`, `lvs-dns`
(plus any scenario-less topology, which renders in view mode only).

The bundled `data/` is a **pinned snapshot** of the canonical flow data in
`hop-common-manual/explorer/examples/` (the single source). It is refreshed
with `scripts/sync-data.mjs` — see [Updating the data](#updating-the-data).
`data/source.json` records the origin SHA. Alternatively, set `dataUrl`
(Config below) to consume the **published data layout** (hop-common-manual
GitLab Pages `explorer/data/`) at runtime — the same CI-validated data, no
snapshot bump required.

## Scenario data contract

The scenario document structure is described by:

- `scenario.schema.json` — a standalone JSON Schema (draft 2020-12), usable by
  any validator without importing this package.
- `src/scenario/schema.ts` — the same schema as a TS object
  (`SCENARIO_JSON_SCHEMA`) plus the TypeScript types.

Data examples (real scenario documents) live in `data/scenario-*.yml`. Each is a
single YAML document; `getScenario(id)` returns it parsed to JSON (with the
owning `topology` id stamped).

A minimal shape (abbreviated from `data/scenario-lvs-dns-dns-vip.yml`):

```json
{
  "id": "lvs-dns",
  "name": "DNS クエリ (LVS/DSR)",
  "topology": "lvs-dns",
  "overview": { "full": "…", "description": "…" },
  "steps": [
    {
      "title": "クライアントが VIP へ DNS クエリを送る",
      "desc": "…",
      "state": { "lvs1": "MASTER (VIP)" },
      "events": [
        { "kind": "local", "node": "client", "label": "www.example.com を解決", "text": "…" },
        {
          "kind": "pkt",
          "from": "client",
          "to": "lvs1",
          "color": "blue",
          "label": "DNS クエリ",
          "packet": { "summary": "…", "layers": [ { "ipv4": { "src": "10.0.0.10", "dst": "10.0.0.51", "proto": 17 } } ] }
        }
      ]
    }
  ]
}
```

## Consumer access

Programmatic (the plugin instance). Data-dependent methods are async —
they resolve the active data source (bundled snapshot or `dataUrl`):

```ts
await plugin.listScenarios()              // ScenarioSummary[]
await plugin.getScenario('lvs-dns')       // ScenarioDoc
plugin.scenarioSchema()                   // the JSON Schema object (sync)
await plugin.listTopologies()             // ['ra','ipsec',...]
await plugin.fetchTopology()              // SourceNetwork for config.sample
```

Generic (any consumer that holds a `DataSourcePlugin`, e.g. the server API):

```ts
await plugin.nativeApi('scenario.list', {})
await plugin.nativeApi('scenario.get', { id: 'lvs-dns' })
await plugin.nativeApi('scenario.schema', {})
await plugin.nativeApi('topology.list', {})
```

## Updating the data

The canonical flow data lives in `hop-common-manual/explorer/examples/`
(one sample = `topology.yaml` + `scenario/*.yml`, validated by that repo's CI:
packet verification + scenario-id gate). This plugin carries a **pinned
snapshot** of it — do not hand-edit `data/*.yaml`.

To refresh the snapshot:

```sh
# from a local hop-common-manual checkout (working tree):
node scripts/sync-data.mjs --source /path/to/hop-common-manual
# pinned (git archive of the SHA, working tree untouched):
node scripts/sync-data.mjs --source /path/to/hop-common-manual --sha <sha>
# no local checkout (CI; clones into a temp dir):
node scripts/sync-data.mjs --repo <git-url> --sha <sha>
```

The script rewrites `data/` (`topology-<sample>.yaml`,
`scenario-<sample>-<name>.yml`), records the origin in `data/source.json`, and
regenerates `src/generated-data.ts`. Commit the result together with any code
changes.

For live data instead of a snapshot bump, configure `dataUrl` to the published
layout (hop-common-manual Pages serves `explorer/data/` — `manifest.json` plus
the same YAML files; `manifest.json` lists each scenario's path in `file`).

Only **public** samples belong here. Operational/internal examples (real
addresses, hostnames) stay out of this plugin; an lldp-exported topology that
passes the public review can be added to the snapshot like any other sample.
