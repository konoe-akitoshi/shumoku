---
id: library-examples
route: examples
locale: en
title: Examples
description: Runnable topology YAML files and a sample data-source plugin.
---
# Examples

Sample network YAML files in `libs/@shumoku/core/examples/` and a sample plugin in
`apps/server/examples/sample-plugin/`. Render any of the YAML files with the CLI from a clone of the
repository:

```bash
npx @shumoku/cli render libs/@shumoku/core/examples/full-featured.yaml -o diagram.svg
```

| File | Shows |
|------|-------|
| [`full-featured.yaml`](../../../../libs/@shumoku/core/examples/full-featured.yaml) | A broad feature showcase |
| [`device-status.yaml`](../../../../libs/@shumoku/core/examples/device-status.yaml) | Per-device status visualization |
| [`enterprise-ogp.yaml`](../../../../libs/@shumoku/core/examples/enterprise-ogp.yaml) | A realistic enterprise network with a virtual ISP–ONU link |
| [`location-based.yaml`](../../../../libs/@shumoku/core/examples/location-based.yaml) | Grouping nodes by location |
| [`prefix-subgraph.yaml`](../../../../libs/@shumoku/core/examples/prefix-subgraph.yaml) | Grouping by IP prefix / subnet |
| [`netbox-enhanced.yaml`](../../../../libs/@shumoku/core/examples/netbox-enhanced.yaml) | A NetBox-derived topology |

[`apps/server/examples/sample-plugin/`](../../../server/examples/sample-plugin) is a minimal external data-source plugin (`sample-hosts`) — see its [README](../../../server/examples/sample-plugin/README.md).

See the [YAML Reference](https://docs.shumoku.dev/library/yaml) for the full format.
