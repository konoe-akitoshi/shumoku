# Shumoku Roadmap

This is a living, best-effort view of where Shumoku is heading. It is **not a
commitment or a delivery schedule** — priorities and timing change as we learn.
For *how* roadmap decisions are made (and how partners/enterprise requests are
handled), see [GOVERNANCE.md](GOVERNANCE.md#roadmap).

Last updated: 2026-12

## Themes

- **Trustworthy diagrams**: keep the generated map close to the source of truth, and show where the record and the
  network disagree.
- **Live operations**: traffic and alerts on the same map.
- **Easy adoption**: a short path from an empty server to your own network on the map.

## Now (in progress)

- **Server 0.3.1**: when the record (for example NetBox) and an observation (LLDP) name different ports for one
  cable, draw one line and mark the disagreement, instead of two lines
  ([#968](https://github.com/konoe-akitoshi/shumoku/pull/968),
  [#969](https://github.com/konoe-akitoshi/shumoku/pull/969)).

## Next (near-term)

- **SNMP on a schedule**: devices are read over SNMP when a person asks today; reading them on the polling
  schedule comes next.

## Later / exploring

- **Network scan**: give Shumoku a subnet and let it find the devices and their LLDP neighbors, so a network with
  no inventory and no monitoring system can still be drawn. Today a device is registered by hand or comes from a
  source such as NetBox or Zabbix.
- **OIDC login** for the Server ([#712](https://github.com/konoe-akitoshi/shumoku/issues/712)).

## Recently shipped

- **Server 0.3.0** (2026-11-30): a new drawing engine, a new YAML format, a rewritten NetBox plugin, SNMP as an
  ordinary source, and alert polling moved to the server.
  [Release notes](https://github.com/konoe-akitoshi/shumoku/releases/tag/server-v0.3.0).

## How to influence the roadmap

- 💡 **Share an idea or use case** → [Discussions](https://github.com/konoe-akitoshi/shumoku/discussions)
- 🐛 **Concrete bug or feature request** → [Issues](https://github.com/konoe-akitoshi/shumoku/issues)

Feedback from users — including enterprise users and partners — is welcome and
genuinely valued. As noted in [GOVERNANCE.md](GOVERNANCE.md#roadmap), a request
being filed does not guarantee it will be scheduled or implemented; prioritization
is at the discretion of the maintainers and Project Lead.
