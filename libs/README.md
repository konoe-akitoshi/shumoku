# libs/

The Shumoku libraries — the rendering engine, its supporting packages, and the data-source plugins.

## Core engine & renderers

| Package | What it is |
|---------|-----------|
| [`@shumoku/renderer`](@shumoku/renderer) | The one published library: SVG (`/static`), standalone HTML (`/html`) and the Svelte kit that draws core's Scene (pan/zoom camera, overlays). Publishes core inside it. Start here. |
| [`@shumoku/core`](@shumoku/core) | Models, YAML reader, the drawing engine (`drawNetwork`), themes, plugin kit. Browser-safe and render-agnostic. Private. |
| [`@shumoku/renderer-png`](@shumoku/renderer-png) | PNG output (Node.js, via resvg), for the CLI and the Server. Private. |
| [`@shumoku/catalog`](@shumoku/catalog) | Device / service catalog (vendor, model, SNMP sysObjectID). Private. |
| [`@shumoku/plugin-sdk`](@shumoku/plugin-sdk) | Node HTTP client + pagination for data-source plugins. Private. |

## Data-source plugins

[`plugins/`](plugins) — all private and bundled in the Server; each implements `DataSourcePlugin` and translates its upstream vocabulary into core's neutral types at the boundary:

| Plugin | Capabilities |
|--------|--------------|
| [`zabbix`](plugins/zabbix) | metrics, hosts, topology, alerts |
| [`prometheus`](plugins/prometheus) | metrics, hosts, alerts |
| [`netbox`](plugins/netbox) | topology, hosts |
| [`grafana`](plugins/grafana) | alerts |
| [`aruba-instant-on`](plugins/aruba-instant-on) | hosts, metrics, alerts |
| [`network-scan`](plugins/network-scan) | autoscan (SNMP / LLDP discovery) |
| [`arista-cv-cue`](plugins/arista-cv-cue) | topology, hosts, metrics, alerts |
| [`huawei-nce-campus`](plugins/huawei-nce-campus) | topology, hosts, metrics, alerts |
| [`newrelic`](plugins/newrelic) | topology, hosts, metrics, alerts |

See [Plugin Authoring](../docs/plugin-authoring.md) to write your own.
