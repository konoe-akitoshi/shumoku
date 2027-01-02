<div align="center">

<img src="assets/logos/logo-symbol.svg" alt="" width="88" height="88">

# Shumoku

### Network diagrams that don't drift away from reality.

Shumoku draws your network from NetBox, Zabbix, SNMP/LLDP or YAML,
and shows live traffic and alerts on the same map. Self-hosted and open source.

[![npm version](https://img.shields.io/npm/v/@shumoku/renderer.svg)](https://www.npmjs.com/package/@shumoku/renderer)
[![License: AGPL-3.0](https://img.shields.io/badge/License-AGPL--3.0-blue.svg)](./LICENSE)
[![OpenSSF Best Practices](https://www.bestpractices.dev/projects/13294/badge)](https://www.bestpractices.dev/projects/13294)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/konoe-akitoshi/shumoku/badge)](https://scorecard.dev/viewer/?uri=github.com/konoe-akitoshi/shumoku)
[![Discord](https://img.shields.io/discord/1476527182669938720?logo=discord&logoColor=white&label=Discord)](https://discord.gg/dyYbEsDZYr)
[![Buy Me A Coffee](https://img.shields.io/badge/Buy%20Me%20A%20Coffee-support-yellow?logo=buy-me-a-coffee&logoColor=white)](https://buymeacoffee.com/akitoshi)

[**Docs**](https://docs.shumoku.dev/server) &nbsp;·&nbsp; [**Playground**](https://www.shumoku.dev/playground) &nbsp;·&nbsp; [**Roadmap**](ROADMAP.md) &nbsp;·&nbsp; [**Blog**](https://www.shumoku.dev/blog) &nbsp;·&nbsp; [**Discord**](https://discord.gg/dyYbEsDZYr)

</div>

<img src="assets/readme/hero.gif" alt="The map draws itself from the data, traffic starts to flow, three alerts fire and the view moves to the devices they name" width="100%">

## Try it

```bash
# a random admin password, kept in .shumoku/admin-password
install -d -m 700 .shumoku && openssl rand -base64 32 > .shumoku/admin-password
docker run -d --name shumoku -p 8080:8080 -v shumoku-data:/data \
  -v "$PWD/.shumoku/admin-password:/run/secrets/shumoku_admin_password:ro" \
  -e SHUMOKU_BOOTSTRAP_ADMIN_PASSWORD_FILE=/run/secrets/shumoku_admin_password \
  -e DEMO_MODE=true \
  ghcr.io/konoe-akitoshi/shumoku:latest
```

Open `http://localhost:8080`, sign in with the password in `.shumoku/admin-password`, and open **Sample Network**.
Remove `-e DEMO_MODE=true` to start with an empty server, then add your own sources. Compose, Kubernetes (Helm) and systemd are in the
[Server Setup Guide](apps/server/README.md).

No Docker at hand? Draw a network from YAML in the [Playground](https://www.shumoku.dev/playground).

<picture><source media="(prefers-color-scheme: dark)" srcset="assets/readme/server-dark.png"><img src="assets/readme/server-light.png" width="100%" alt="Shumoku Server 0.3.0 showing the sample network with live traffic"></picture>

## What you get

<table>
<tr>
<td width="50%" valign="top">
<picture><source media="(prefers-color-scheme: dark)" srcset="assets/readme/traffic-dark.png"><img src="assets/readme/traffic-light.png" width="100%" alt="Server 0.3.0: links colored by traffic load"></picture>
<p align="center"><strong>Traffic on the links</strong><br><sub>Each link is colored by its load, from Zabbix, Prometheus and other sources.</sub></p>
</td>
<td width="50%" valign="top">
<picture><source media="(prefers-color-scheme: dark)" srcset="assets/readme/alerts-dark.png"><img src="assets/readme/alerts-light.png" width="100%" alt="A Server 0.3.0 dashboard: three new alerts in the list, and the map moved to the three devices they name, outlined in red"></picture>
<p align="center"><strong>Alerts on the map</strong><br><sub>On a dashboard, the devices an alert names are outlined in the severity color, and the map can follow new alerts to them.</sub></p>
</td>
</tr>
<tr>
<td width="50%" valign="top">
<picture><source media="(prefers-color-scheme: dark)" srcset="assets/readme/widths-dark.png"><img src="assets/readme/widths-light.png" width="100%" alt="Links from 100M to 100G drawn at four widths, each end labeled with its interface name"></picture>
<p align="center"><strong>Drawn the way you would draw it</strong><br><sub>Faster links are drawn wider, ports carry the device's own interface names, redundant pairs stand side by side.</sub></p>
</td>
<td width="50%" valign="top">
<picture><source media="(prefers-color-scheme: dark)" srcset="assets/readme/same-diagram-dark.png"><img src="assets/readme/same-diagram-light.png" width="100%" alt="The same network with and without its internet node, drawn in the same shape"></picture>
<p align="center"><strong>The same network, the same diagram</strong><br><sub>Upstream is on top, with or without an internet node. There are no coordinates to maintain.</sub></p>
</td>
</tr>
</table>

Also in the Server: dashboards that combine maps and metric widgets, and read-only share links.

## Where the data comes from

| Source | What Shumoku reads |
|---|---|
| **NetBox** | Devices, cables end to end, virtual chassis, clusters, VLANs and prefixes |
| **Zabbix** | Hosts, LLDP neighbor links, traffic and alerts |
| **SNMP / LLDP** | Interfaces and LLDP neighbors, read from the devices |
| **Prometheus** | Link traffic (SNMP / node exporter), hosts and Alertmanager alerts |
| **Grafana** | Alerts, by webhook or Alertmanager |
| **Arista CV-CUE · Huawei NCE-Campus · New Relic** | Devices, links, metrics and alerts from each service |
| **Aruba Instant On** | Devices, metrics and alerts |
| **YAML** | A network written by hand, in the [YAML format](https://docs.shumoku.dev/library/yaml) |

Several sources can describe one network. Shumoku matches the devices across them and draws one map.

Reading a subnet to find devices on its own is on the [roadmap](ROADMAP.md); today a device is registered, or comes from one of the sources above.
To add a source of your own, see [Plugin Authoring](apps/docs/content/project/plugin-authoring.md).

## In the field

<p align="center"><img src="assets/screenshots/dashboard.png" alt="Shumoku on the JANOG57 NOC live stream" width="640"></p>

Shumoku ran in the NOC of JANOG57, a meeting of the Japan Network Operators' Group, on the live stream above
(an earlier version of the drawing), and at Inter BEE 2026. More on the [blog](https://www.shumoku.dev/blog).

## Why

> **Networks need maps, too.** &emsp;<span lang="ja">ネットワークにも、地図を。</span>

A network diagram is drawn by hand, updated by hand, and slowly drifts away from the network. Shumoku treats the
diagram as a generated view of the network: it is drawn from the data, and drawn again when the data changes.
It still has to read like a diagram an engineer drew, so the layout is the part we work on most.

Read the full [design philosophy](apps/docs/content/project/philosophy.md).

## For developers

The drawing engine is also a library, a CLI and an editor.

The layout is not force-directed and not ELK. Ranks, left-to-right order and wire routes are decided from the
network's relations first, and coordinates are solved once at the end, so the same network gives the same drawing.
See [Architecture](apps/docs/content/project/architecture.md).

| Product | What it does | Path |
|---|---|---|
| **Server** | Maps with live traffic and alerts, dashboards, share links | [`apps/server`](apps/server) |
| **Library + CLI** | A network YAML to SVG / HTML in Node or the browser, PNG in Node | [`libs/@shumoku/renderer`](libs/@shumoku/renderer), [`apps/cli`](apps/cli) |
| **Editor** | Design a network visually and derive a bill of materials: [editor.shumoku.dev](https://editor.shumoku.dev/) | [`apps/editor`](apps/editor) |

### YAML

```yaml
name: Simple Network

groups:
  - id: core
    label: Core Layer

nodes:
  - id: rt-01
    label: Router 01
    type: router
    product: yamaha/rtx3510
    group: core

  - id: sw-01
    label: Switch 01
    type: l3-switch
    group: core

links:
  - endpoints:
      - { node: rt-01, port: lan1 }
      - { node: sw-01, port: ge-0/0/0 }
    speed: 10G
```

### Library

The renderer is published to npm as `@shumoku/renderer`, with the drawing engine inside.

```bash
npm install @shumoku/renderer
```

```typescript
import { readNetworkModel, renderNetworkSvg } from '@shumoku/renderer/static'
import { renderHtml, setIIFE } from '@shumoku/renderer/html'
import { INTERACTIVE_IIFE } from '@shumoku/renderer/html/iife-string'

const model = readNetworkModel(yamlString)
const svg = renderNetworkSvg(model)

// Interactive HTML (pan / zoom / tooltips)
setIIFE(INTERACTIVE_IIFE)
const html = renderHtml(model, { title: 'My Network' })
```

For PNG, use the CLI.

### CLI

```bash
npx @shumoku/cli render network.yaml -o diagram.svg
npx @shumoku/cli render network.yaml -f html -o diagram.html
npx @shumoku/cli render network.yaml -f png -o diagram.png --scale 3
```

<details>
<summary>Packages</summary>

Published to npm:

| Package | Path | Description |
|---------|------|-------------|
| [`@shumoku/renderer`](libs/@shumoku/renderer) | `libs/@shumoku/renderer` | SVG, standalone HTML and the Svelte renderer, with the drawing engine inside |
| [`@shumoku/cli`](apps/cli) | `apps/cli` | `shumoku render` command-line tool, PNG included |

Private to the workspace:

| Package | Path | Description |
|---------|------|-------------|
| [`@shumoku/core`](libs/@shumoku/core) | `libs/@shumoku/core` | Pure network schema, data models, YAML reader/writer (`js-yaml` only) |
| [`@shumoku/renderer-png`](libs/@shumoku/renderer-png) | `libs/@shumoku/renderer-png` | PNG output (Node.js, via resvg), for the CLI and the Server |
| [`@shumoku/catalog`](libs/@shumoku/catalog) | `libs/@shumoku/catalog` | Device / service catalog (vendor, model, sysObjectID) |
| [`@shumoku/plugin-sdk`](libs/@shumoku/plugin-sdk) | `libs/@shumoku/plugin-sdk` | Plugin contract types, pure plugin-kit, observation models + Node HTTP client (`/http`) |

Data-source plugins live in [`libs/plugins`](libs/plugins), all bundled in the Server: `zabbix`, `prometheus`, `netbox`, `grafana`, `aruba-instant-on`, `arista-cv-cue`, `huawei-nce-campus`, `newrelic`, `network-scan`.

</details>

### Contributing

Setup, tests and pull requests are in [CONTRIBUTING.md](CONTRIBUTING.md). The repository is a pnpm workspaces
monorepo with tasks run by Vite+. Sample network YAML files are in [`libs/@shumoku/core/examples/`](libs/@shumoku/core/examples) and a sample plugin is in [`apps/server/examples/sample-plugin/`](apps/server/examples/sample-plugin); [Examples](apps/docs/content/library/examples.md) lists them.

## Documentation

- [Server Guide](https://docs.shumoku.dev/server) — Setup, data sources, dashboards
- [YAML Reference](https://docs.shumoku.dev/library/yaml) — Full YAML syntax
- [Roadmap](ROADMAP.md) — What is being worked on, and what comes later
- [Architecture](apps/docs/content/project/architecture.md) — Monorepo overview, load pipeline, drawing engine
- [Plugin Authoring](apps/docs/content/project/plugin-authoring.md) — Writing a `DataSourcePlugin`: capability mixins, data shapes, severity mapping

## Community & governance

Shumoku is an open-source project led by [@konoe-akitoshi](https://github.com/konoe-akitoshi).
Contributions are welcome under the AGPL-3.0 license.

- [Contributing](CONTRIBUTING.md) — dev setup, pull requests, DCO sign-off
- [Governance](GOVERNANCE.md) — roles, decision-making, releases
- [Support](SUPPORT.md) — community help on GitHub · [Commercial support](COMMERCIAL_SUPPORT.md) — paid implementation / integration services
- [Code of Conduct](CODE_OF_CONDUCT.md) · [Security](SECURITY.md) · [Brand guidelines](TRADEMARK.md) · [Name & logo story](apps/docs/content/project/origin.md) (Japanese)
- News: [@shumoku_dev](https://x.com/shumoku_dev) on X · [Blog](https://www.shumoku.dev/blog)

## License

Shumoku is free and open-source software, licensed under **AGPL-3.0**
([LICENSE](./LICENSE)).

For enterprise use, we provide paid commercial **support and implementation
services** (deployment, NetBox/Zabbix integration, PoC, custom plugin
development, priority handling) — separate from the open-source license, in
collaboration with our commercial support partner. See
[COMMERCIAL_SUPPORT.md](COMMERCIAL_SUPPORT.md), or reach out at
[contact@shumoku.dev](mailto:contact@shumoku.dev). If AGPL-3.0 does not fit your
use case, contact us to discuss the options.
