# shumoku-plugin-netbox

## 0.3.2

### Patch Changes

- d5f9beb: Device attributes are configuration. A node's `address`, `sysName`, `chassisId` and `mac` and a
  port's `mac` are fields of the network YAML (`inputModel.Node` / `Port`); `resolveNetwork` matches
  nodes on them (and on a node's segment addresses) plus each source's own `vendorIds`, which stay in
  the source's observation with a port's `ifIndex`. The `identity` field is gone from the observation
  record, and the drawn graph (`Node`, `NodePort`, `Link`, `Subgraph`, `NetworkGraph`) carries no
  `identity`, `provenance`, `entityId`, `attachments`, `metadata` or `exclusions`: `toNetworkGraph(model)`
  takes no observation and `fromNetworkGraph(graph)` returns a `NetworkModel`. The graph-shaped
  `resolve()` / `SnapshotEntry` / `ResolvedGraph`, `graphToSource`, `stampObserved` and
  `deriveMappingFromGraph` are removed; `deriveMapping(graph, observation)`,
  `effectivePolicyForNode(graph, observation, node)`, `nodeIdentityKeys(DeviceKeys)`,
  `portIdentityKeys(PortKeys)`, `deviceKeysOfIdentity`, `segmentAddressesOf`, `deviceAttributes` and
  `vendorIdsOf` replace them. `validateTopologyIdentityContract` reports `portsMissingName` instead of
  `portsMissingIfName`. Topology plugins write the attributes on the nodes and ports they return.
- 2f97008: A source says what it claims: `record` (what is written down to be so) or `observation` (what the devices say now, the default) — `PluginDescriptor.claims`, `SourceSnapshot.claims`. Where a record and an observation put the same cables between two devices on different ports, and leave as many lines of each, `resolveNetwork` draws one line per cable, as observed, marks it `conflicting` and keeps the record's ports (`metadata.recordedPorts`). NetBox declares itself a record.
- Updated dependencies [e0f3f23]
- Updated dependencies [2d11fb6]
- Updated dependencies [570c86e]
- Updated dependencies [60d6f2f]
- Updated dependencies [06e285d]
- Updated dependencies [d5f9beb]
- Updated dependencies [64a17e6]
- Updated dependencies [21975fc]
- Updated dependencies [eafc704]
- Updated dependencies [2399f57]
- Updated dependencies [c529402]
- Updated dependencies [6a60133]
- Updated dependencies [67b9c38]
- Updated dependencies [eb1f58e]
- Updated dependencies [b262fe4]
- Updated dependencies [fea9b1c]
- Updated dependencies [0cdb65b]
- Updated dependencies [85deaf1]
- Updated dependencies [bcefedd]
- Updated dependencies [317dd26]
- Updated dependencies [e5d6270]
- Updated dependencies [7b6eab6]
- Updated dependencies [344c90e]
- Updated dependencies [2f97008]
- Updated dependencies [475ba09]
- Updated dependencies [65cfb65]
  - @shumoku/core@0.7.0
  - @shumoku/plugin-sdk@0.1.2

## 0.3.1

### Patch Changes

- e2fef05: **NetBox maps into the input model as designed** (`docs/plugins/netbox-mapping.md`). Cabled links come from `connected_endpoints` (through patch panels and circuits) and carry `speed`, and `cable` / `length` only for a single cable; LAGs are connections; providers and provider networks are `external` nodes with their ASN; tunnels, virtual circuits, L2VPNs and VM adapters are virtual links; virtual chassis, FHRP groups and hypervisor clusters are redundancy sets; VLANs, prefixes, addresses and VRFs become segments and routing domains; a cluster of a `cloudClusterTypes` type is a cloud that hosts its VMs. Nodes are recognized by `mgmtIp` and the NetBox ids, not by a `sysName` taken from a name. Planned and inventory devices and circuits are left out by default.
  
  **Removed:** the `groupBy` option (`tag`, `prefix`), the tag-to-level mapping (`DEFAULT_TAG_MAPPING`, `TAG_PRIORITY`), `colorByCableType` and every colour. New options: `groupDepth`, `cloudClusterTypes`, `roleTypes`, `tenantFilter`, `statusFilter`, `circuitStatusFilter`. `convertToSourceNetwork` and `toYaml` now take the fetched lists (`NetBoxClient.fetchTopologyData()`) instead of the response wrappers.
  
  A prefix that is a segment of its own is labelled with the prefix, not the made-up id. The client keeps at most four requests out to NetBox at once, so a sync does not take as many workers and database connections as there are lists.
- Updated dependencies [173780d]
- Updated dependencies [62252ae]
- Updated dependencies [5bece3c]
  - @shumoku/core@0.6.0

## 0.3.0

### Minor Changes

- 6f89ee5: **Topology comes back as a `SourceNetwork`, the input's own shape** (see `@shumoku/core`). `fetchTopology()` resolves to one, and the server merges it with the project's configuration.
  
  - NetBox: `toYaml` writes the new network YAML from `convertToSourceNetwork`. The older graph converter and the per-location YAML converter are removed. Links no longer set the removed `arrow` field, and nodes no longer carry `rank`.
  - Zabbix: LLDP links carry their speed.
  - **Fixed:** the plugins name `@shumoku/core` and `@shumoku/plugin-sdk` by version range. 0.2.30 declared `workspace:*` and could not be installed from npm.

### Patch Changes

- Updated dependencies [6f89ee5]
  - @shumoku/core@0.5.0

## 0.2.30

### Patch Changes

- Updated dependencies [9830a35]
- Updated dependencies [0e8b8b4]
- Updated dependencies [704357a]
  - @shumoku/core@0.4.2

## 0.2.29

### Patch Changes

- 5c5fc62: NetBox: pick the Authorization scheme from the token shape — `Bearer` for
  v2 tokens (`nbt_<id>.<secret>`, NetBox 4.5+) and `Token` for legacy v1 —
  and strip a pasted `Token `/`Bearer ` prefix. The token detail page shows
  the full "example usage" header, so pasting it verbatim previously doubled
  the scheme (`Authorization: Token Token …`) and returned HTTP 403. This
  fixes that and adds v2-token support ahead of v1 removal in NetBox 4.7.
- Updated dependencies [cbc429d]
  - @shumoku/core@0.4.1
  - @shumoku/plugin-sdk@0.1.1

## 0.2.28

### Patch Changes

- Updated dependencies [97a473f]
  - @shumoku/core@0.4.0

## 0.2.27

### Patch Changes

- Updated dependencies [78f6864]
  - @shumoku/core@0.3.1

## 0.2.26

### Patch Changes

- 93cf51c: **netbox**: style circuit links from the real leg cable instead of a hardcoded
  `smf`. The circuit-termination API embeds only an abbreviated cable reference
  (no `type`), so the builder now joins it by id against the already-fetched
  cable list; when the type genuinely can't be resolved the link is left
  unstyled rather than pretending the fiber type is known.
- ba3d39e: **netbox**: import circuits (provider-supplied transport) that the plain
  cable-walker dropped. A device interface cabled to a circuit-termination rather
  than to another device was skipped entirely, so dark fibers between sites and
  uplinks to providers were invisible.

  - Fetch `/api/circuits/circuits/` + `/api/circuits/circuit-terminations/` and
    join each circuit back to the device interface it lands on.
  - A circuit whose both ends land on owned devices becomes a device↔device link
    (the provider/CID is the label, the port speed the rate).
  - A circuit with only one owned end synthesizes a single provider boundary node
    (`DeviceType.Internet`) per provider and links the device to it.
  - Non-active circuits (e.g. `planned`) render dashed.
  - Circuits are optional: instances without the circuits app, or a token without
    access, degrade to the device/cable graph without failing the sync.

- 3764162: NetBox topologies now render as a proper top-down dependency hierarchy.

  - **netbox**: stamp `metadata.location` (site/location slug) on device nodes. The
    composite layout keys its zones off `metadata.location`, so NetBox topologies
    previously never qualified and fell back to the flat-tree engine even though
    NetBox knows each device's site/location. Matches the Zabbix plugin.
  - **core (composite layout, role-driven / typed graphs only)**: place nodes and
    subgraphs by their wiring (link) dependency.

    - Apex = the most peripheral boundary device (WAN edge router), chosen by BFS
      eccentricity instead of the device-type tier table (which ranked firewall
      above router and inverted the hierarchy). NetBox cables are undirected, so
      the root is the only orientation input.
    - Grow the tree from the root with each parent centred over its subtree
      (tidy-tree), so the apex sits centre-top instead of being left-anchored.
    - Spread tiers horizontally (drop the square-aspect row/band wraps) so the
      hierarchy reads wide instead of being squeezed into a tall column.
    - Band sibling zones by their real BFS depth (not the sink-bumped depth), so
      buildings at the same tier sit side by side instead of one being stranded a
      band higher.

    Untyped (discovered/TTDB) graphs are unchanged — every new path is gated behind
    a "typed inventory" check.

- bc172fb: **netbox**: derive link bandwidth from the interface _type_ when the operating
  `speed` field is unset. NetBox's `speed` officially records the operating
  speed and is rarely populated; the nominal capacity lives in `type`, a
  required, NetBox-maintained enum whose Ethernet entries follow IEEE 802.3
  naming (`100gbase-x-qsfp28` = 100 Gb/s). Explicit `speed` still wins; a link
  runs at the lower of its two ends; entries with no fixed rate (virtual / lag /
  wireless / SONET…) stay unrated. This lights up bandwidth-proportional link
  widths and utilization denominators across the whole topology instead of only
  on circuit links.
- 30a6763: **netbox**: synthesized provider boundary nodes now expose one handoff port per
  circuit landing on them, and circuit links reference that port. Previously the
  provider side of an uplink was a portless endpoint (`port: ''`), so two uplinks
  to the same provider converged on the bare node — violating the LinkEndpoint
  contract ("must reference an existing port") and the 1-port-=-1-link invariant.
  Port id = the circuit's `cid` (stable across rescans; `ifName` defaults to it
  on ingest, satisfying the identity contract).
- dcf0925: **netbox**: place synthesized provider boundary nodes in an "Upstream" region so
  they survive scoped resolution. A parentless node is dropped under the deployed
  default `scope_mode: auto` (which closes the world to the topology source's
  regions and drops any node outside one), so upstream provider nodes and their
  uplink links vanished on a real deployment even though they rendered fine under
  `open` scope. The provider node now parents into a source-emitted `upstream`
  subgraph, making it a member of a closed region — and grouping upstream
  providers together, matching how a physical diagram draws them.
- a8457bf: Populate `Host.identity` in `getHosts()` so node auto-mapping can bind a
  topology node to a monitored host by a stable key (mgmtIp > chassisId >
  sysName > vendorId) instead of only fuzzy name matching. Previously only the
  zabbix plugin filled host identity (the original PoC was Zabbix-only), so
  mapping e.g. a NetBox topology onto Prometheus/SNMP hosts matched nothing —
  the hosts were named by IP/hostname while the nodes were named by device
  name, and with no shared identity key auto-map produced zero matches.

  - **prometheus**: derive identity from the `instance` label — an IPv4 target
    (bare or `IP:port`, e.g. an SNMP target) becomes `mgmtIp`; a hostname
    becomes `sysName`.
  - **netbox**: mirror the topology-node identity (`mgmtIp` from `primary_ip`,
    `sysName` from device name) on the host side too.
  - **aruba-instant-on**: `mgmtIp` from `ipAddress`, `mac` from `macAddress`,
    and `{ 'aruba-serial': … }` in `vendorIds`; the operator-editable `name`
    stays a `displayName`, never `sysName`.

- 38b4086: Add a first-class `secret` flag to plugin config schemas.

  `PluginConfigProperty` gains `secret?: boolean`, and `@shumoku/core/plugin-kit`
  exports `isSecretProp`. Secret-ness is declared once on the schema
  (`secret: true`; `format: 'password'` is still honoured for back-compat), so the
  host can render token/password fields masked with a show/hide reveal toggle and
  suppress password-manager autofill from a single definition — no per-plugin
  branches, no hard-coded field-name lists.

  Bundled plugins mark their token/password/webhook-secret fields with
  `secret: true`.

- Updated dependencies [1be13c4]
- Updated dependencies [d9625fb]
- Updated dependencies [e60404d]
- Updated dependencies [14db853]
- Updated dependencies [48199ff]
- Updated dependencies [d2b560c]
- Updated dependencies [97a4cf6]
- Updated dependencies [b19c2ec]
- Updated dependencies [6dcfdc3]
- Updated dependencies [caf0c50]
- Updated dependencies [97a4cf6]
- Updated dependencies [d943f92]
- Updated dependencies [3764162]
- Updated dependencies [4639a38]
- Updated dependencies [912bf6f]
- Updated dependencies [d2051be]
- Updated dependencies [e5c79a4]
- Updated dependencies [2e27e77]
- Updated dependencies [caf0c50]
- Updated dependencies [caf0c50]
- Updated dependencies [38b4086]
- Updated dependencies [a8370b8]
- Updated dependencies [091471f]
  - @shumoku/core@0.3.0
