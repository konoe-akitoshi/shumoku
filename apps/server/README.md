# @shumoku/server

Real-time network topology visualization and monitoring server for [Shumoku](https://github.com/konoe-akitoshi/shumoku). Connect data sources, overlay live metrics and alerts on your diagrams, build dashboards, and share read-only views.

A **Node.js + [Hono](https://hono.dev)** API with an SQLite store and a **SvelteKit** web UI, split into two workspaces:

- [`api/`](api) — `@shumoku/server-api`: HTTP + WebSocket, SQLite, the data-source plugin loader
- [`web/`](web) — `@shumoku/server-web`: SvelteKit single-page UI

> The server **runs from source** — it is not a published npm package. Use Docker, the workspace dev scripts, or a build (below).

## Features

- **Multi-source** — Zabbix, Prometheus, NetBox, Grafana, Aruba Instant On, Arista CV-CUE, and SNMP/LLDP network discovery
- **Real-time metrics** — WebSocket live updates for link utilization and node status
- **Weathermap** — links color-coded by traffic load
- **Dashboards** — gridstack widget layouts combining topologies and metrics
- **Shareable links** — token-gated, read-only public views (no login)
- **Interactive diagrams** — pan and zoom the whole network, drawn on one page
- **Docker-ready** — single container with SQLite persistence

## Quick start

### One-command install (fresh Linux host)

Provisions Docker (if missing), drops a `compose.yaml` + `.env` into `./shumoku`,
and starts the service — for a bare VM you just SSH'd into:

```bash
curl -fsSL https://raw.githubusercontent.com/konoe-akitoshi/shumoku/main/apps/server/scripts/install.sh | sh
```

Configure via environment variables (pin a version and use port 80 for production):

```bash
curl -fsSL https://raw.githubusercontent.com/konoe-akitoshi/shumoku/main/apps/server/scripts/install.sh \
  | SHUMOKU_VERSION=0.3.1-beta.1 SHUMOKU_PORT=80 sh
```

Knobs: `SHUMOKU_VERSION` (default `latest`), `SHUMOKU_PORT` (default `8080`),
`DEMO_MODE` (default `false`), `INSTALL_DIR` (default `./shumoku`). Prefer to read
before you pipe? The script is [`scripts/install.sh`](scripts/install.sh).

### Docker image (quickest — no clone)

Create an owner-readable bootstrap secret, then mount it into the container. It
is consumed only when the database has no administrator password; later starts
never overwrite the stored password hash.

```bash
install -d -m 700 .shumoku
openssl rand -base64 32 > .shumoku/admin-password
chmod 600 .shumoku/admin-password
docker run -d -p 8080:8080 -v shumoku-data:/data \
  -v "$PWD/.shumoku/admin-password:/run/secrets/shumoku_admin_password:ro" \
  -e SHUMOKU_BOOTSTRAP_ADMIN_PASSWORD_FILE=/run/secrets/shumoku_admin_password \
  ghcr.io/konoe-akitoshi/shumoku:latest          # http://localhost:8080

# preload a sample network:
docker run -d -p 8080:8080 -e DEMO_MODE=true \
  -v "$PWD/.shumoku/admin-password:/run/secrets/shumoku_admin_password:ro" \
  -e SHUMOKU_BOOTSTRAP_ADMIN_PASSWORD_FILE=/run/secrets/shumoku_admin_password \
  ghcr.io/konoe-akitoshi/shumoku:latest
```

Tags: `X.Y.Z` is the immutable production release and `latest` follows the
newest stable release. `X.Y.Z-beta.N` is an immutable beta and `beta` follows
the newest beta. Main and pull requests are built without being pushed. See the
[container package](https://github.com/konoe-akitoshi/shumoku/pkgs/container/shumoku)
and the [release process](../../docs/releasing.md).

For production, pin an exact version rather than `latest`:

```bash
docker run -d -p 8080:8080 -v shumoku-data:/data \
  -v "$PWD/.shumoku/admin-password:/run/secrets/shumoku_admin_password:ro" \
  -e SHUMOKU_BOOTSTRAP_ADMIN_PASSWORD_FILE=/run/secrets/shumoku_admin_password \
  ghcr.io/konoe-akitoshi/shumoku:0.3.1-beta.1
```

Test the newest beta without changing `latest`:

```bash
docker run -d -p 8080:8080 -v shumoku-beta-data:/data \
  -v "$PWD/.shumoku/admin-password:/run/secrets/shumoku_admin_password:ro" \
  -e SHUMOKU_BOOTSTRAP_ADMIN_PASSWORD_FILE=/run/secrets/shumoku_admin_password \
  ghcr.io/konoe-akitoshi/shumoku:beta
```

### Docker Compose

`compose.yaml` stays unedited — set the knobs in a `.env` file beside it
(`docker compose` loads it automatically). Copy the template and adjust:

```bash
cd apps/server
cp .env.example .env     # SHUMOKU_VERSION / SHUMOKU_PORT / DEMO_MODE
install -d -m 700 .shumoku
openssl rand -base64 32 > .shumoku/admin-password
chmod 600 .shumoku/admin-password
docker compose up -d
```

Or pass them inline for a one-off:

```bash
SHUMOKU_VERSION=0.3.1-beta.1 docker compose up -d
SHUMOKU_PORT=80 docker compose up -d    # production port
DEMO_MODE=true docker compose up -d     # preload a sample network
```

Upgrade by changing `SHUMOKU_VERSION`, then recreating the service:

```bash
docker compose pull
docker compose up -d
```

### From the repo root (dev)

```bash
pnpm install
pnpm run dev:server     # vp run: API (:8080) + web UI (:5173, HMR)
```

The development command binds the API to `127.0.0.1`, generates a fresh 256-bit
Bearer credential for that API process, and stores it locally with owner-only
permissions. It is ignored by production builds and never printed. Use the
credential-aware request wrapper when debugging or automating the development
server:

```bash
pnpm run dev:server:request -- GET /api/topologies
pnpm run dev:server:request -- POST /api/topologies/example/rebuild
pnpm run dev:server:request -- PATCH /api/topologies/example/discovery-policy \
  --json '{"nodes":[]}'
```

The wrapper accepts only `/api/*` paths and sends the credential with the
standard `Authorization: Bearer` scheme. The generated credential is restricted
to the IPv4 or IPv6 loopback address and cannot be sent to a remote origin.
Browser authentication continues to use the existing session cookie. See the
[Hono Bearer Auth middleware](https://hono.dev/docs/middleware/builtin/bearer-auth)
and [RFC 6750](https://datatracker.ietf.org/doc/html/rfc6750.html) for the
underlying standard.

### From apps/server

```bash
cd apps/server
make setup     # first run: install deps + build
make dev       # dev server (or: pnpm run dev)
make start     # production (or: pnpm run start)
make help      # list all targets
```

Web UI: **http://localhost:8080** (prod) or **http://localhost:5173** (dev — proxies `/api` and `/ws` to `:8080`).

## Data sources

Configured entirely from the web UI — forms render generically from each plugin's schema (no per-plugin UI code). Bundled plugins (see each one's README under [`libs/plugins`](../../libs/plugins)):

| Source | Pulls |
|--------|-------|
| **Zabbix** | metrics, hosts, LLDP topology, alerts |
| **Prometheus** | metrics, hosts, alerts (Alertmanager) |
| **NetBox** | topology, hosts |
| **Grafana** | alerts (webhook or Alertmanager) |
| **Aruba Instant On** | hosts, metrics, alerts |
| **Arista CV-CUE** | topology (AP↔switch), hosts (APs + switches), metrics, alerts |
| **Network discovery** | SNMP + LLDP seed-crawl (autoscan) |

## Web UI

| Path | Description |
|------|-------------|
| `/` | Home / overview |
| `/topologies`, `/topologies/:id` | Topology list and live viewer |
| `/dashboards` | Custom widget dashboards |
| `/datasources` | Data source configuration |
| `/plugins` | Installed plugins |
| `/settings` | Application settings |
| `/share/:token` | Public, read-only shared view |
| `/login` | Authentication |

## API

Base path `/api`. (`/api/auth` and `/api/share` are public; everything else requires a session.)

| Endpoint | Description |
|----------|-------------|
| `GET /api/health` | Health check with running build metadata |
| `GET /api/system` | Current build and cached latest-release information |
| `GET /api/admin/status` | Redacted runtime and scheduler diagnostics |
| `GET /api/openapi.json` | Authoritative authenticated OpenAPI 3.1 contract |
| `/api/auth/*` | Authentication |
| `/api/datasources`, `/:id/test`, `/:id/scan` | Data source CRUD, connection test, discovery scan |
| `/api/plugins` | Plugin registry |
| `/api/topologies`, `/:id/render` | Topology CRUD and SVG/HTML render |
| `/api/topologies/:id/sources` | Data sources linked to a topology |
| `/api/topologies/:id/observations`, `/resolved` | Observation history and resolved graph |
| `/api/topologies/:id/discovery-policy` | Network discovery rules |
| `/api/dashboards` | Dashboard CRUD |
| `/api/settings` | Application settings |
| `/api/webhooks` | Inbound webhooks (e.g. Grafana alerts) |
| `/api/share/*` | Public shared topology / dashboard views |
| `GET /api/runtime.js` | Interactive render runtime (IIFE) for the browser |
| `/ws` | WebSocket — real-time metrics stream |

The OpenAPI document is generated from the same Zod schemas that validate every
HTTP route at runtime. It is the source of truth for management, sharing,
discovery, rendering, mapping, sync, plugin, and webhook operations.
`pnpm run openapi:generate` (from the repository root) writes the committed
OpenAPI snapshot. The web client is typed from the routes through Hono's RPC
client (`hc`), not from the snapshot. CI rejects a stale snapshot and any
runtime route missing from the contract. Every operation receives a
deterministic, unique `operationId`, and CI uses `oasdiff` to reject breaking
contract changes against the PR base branch.

JSON errors have one machine-readable envelope. `error` remains as a deprecated
compatibility alias for `message`:

```json
{
  "code": "NOT_FOUND",
  "message": "Topology not found",
  "requestId": "00000000-0000-4000-8000-000000000000",
  "error": "Topology not found"
}
```

### WebSocket

Connect to `ws://<host>/ws` for real-time metrics.

**Client → server:**

```javascript
{ "type": "subscribe", "topology": "<topology-id>" }
{ "type": "filter", "nodes": ["router1"], "links": ["link-0"] }
```

**Server → client:**

```javascript
{
  "type": "metrics",
  "data": {
    "nodes": { "router1": { "status": "up" } },
    "links": { "link-0": { "status": "up", "utilization": 45.2 } },
    "timestamp": 1705849200000
  }
}
```

## Topology YAML

```yaml
name: My Network
nodes:
  - id: router1
    label: Core Router
    type: router
  - id: switch1
    label: Distribution Switch
    type: l2-switch
links:
  - from: router1
    to: switch1
    bandwidth: 10G
```

See the [YAML Reference](https://docs.shumoku.dev/library/yaml) for the full format.

## Environment variables

| Variable | Description | Default |
|----------|-------------|---------|
| `PORT` | Server port | `8080` |
| `HOST` | Bind address | `0.0.0.0` |
| `DATA_DIR` | SQLite data directory | `apps/server/data` (the Docker image sets `/data`) |
| `SHUMOKU_PORT` | External port (Docker Compose) | `8080` |
| `DEMO_MODE` | Load the sample network on an empty DB (`true`/`false`) | `false` |
| `SHUMOKU_BOOTSTRAP_ADMIN_PASSWORD_FILE` | Initial administrator password file; used only when auth is unconfigured | — |
| `SHUMOKU_BOOTSTRAP_ADMIN_PASSWORD` | Initial administrator password value for platforms without secret files | — |
| `SHUMOKU_ALLOW_WEB_SETUP` | Enable browser-driven first-run setup for local development only | `false` |
| `SHUMOKU_SECURE_COOKIES` | Always mark administrator session cookies `Secure` | `false` |
| `SHUMOKU_TRUST_PROXY` | Trust proxy-supplied client IP headers for login throttling | `false` |
| `SHUMOKU_PROXY_AUTH_ENABLED` | Enable reverse-proxy header authentication (see below) | `false` |
| `SHUMOKU_PROXY_AUTH_USER_HEADER` | Header carrying the user identifier | `X-Auth-Request-User` |
| `SHUMOKU_PROXY_AUTH_EMAIL_HEADER` | Fallback email header when the user header is absent | `X-Auth-Request-Email` |
| `SHUMOKU_PROXY_AUTH_ROLE_HEADER` | Header carrying roles/groups (optional) | — |
| `SHUMOKU_PROXY_AUTH_DEFAULT_ROLE` | Role when no role header is configured (`viewer`/`user`/`admin`) | `viewer` |
| `SHUMOKU_PROXY_AUTH_ROLE_MAP` | `group:role,group:role` mapping of groups to roles | — |
| `SHUMOKU_UPDATE_CHECK` | Set to `off` to disable GitHub release checks | enabled |
| `SHUMOKU_GITHUB_TOKEN` | Optional token for a higher GitHub API rate limit | — |
| `HTTP_PROXY` / `HTTPS_PROXY` / `NO_PROXY` | Proxy for outbound HTTP requests, such as to data sources, and the hosts that bypass it | — |

Configuration is otherwise stored in SQLite (`$DATA_DIR/shumoku.db`) and managed from the web UI.

## Authentication and demo deployments

A fresh production server bound beyond loopback fails to start until an
administrator password is supplied through one of the bootstrap variables.
The file variant is preferred for Docker and Kubernetes; do not place the
password in `config.yaml`, a Helm ConfigMap, the image, or source control. The
server hashes it with Argon2id and stores only the hash in SQLite. Existing
authentication is never replaced on restart.

The browser setup endpoint is disabled by default. `pnpm run dev` enables it
while binding the API to loopback; do not set `SHUMOKU_ALLOW_WEB_SETUP=true` on
an externally reachable server.

`DEMO_MODE=true` seeds sample topology data and mock metrics. It does not change
access control. A public demo should run each visitor in an isolated, disposable
container with a per-instance administrator credential; it must not turn an
anonymous request into an application principal or expose management APIs.

When TLS terminates at a reverse proxy, set `SHUMOKU_SECURE_COOKIES=true`. Set
`SHUMOKU_TRUST_PROXY=true` only when the trusted proxy replaces untrusted
`X-Forwarded-For` input.

For reverse-proxy SSO, enable `SHUMOKU_PROXY_AUTH_ENABLED=true` only behind a
proxy that replaces identity and role headers and is the server's only ingress.
Proxy mode ignores local cookies and development bearer credentials. Without a
role header it grants authenticated identities `viewer` by default; with a role
header it denies missing or unrecognized groups. Local login and password changes
are disabled, and logout belongs to the upstream identity provider. Bootstrap
credentials remain required. See the [SSO installation guide](../docs/content/server/guides/installation.guide.en.md)
for group mapping, WebSocket limitations, and emergency local access.

Internally, sessions and proxy headers resolve to a provider-neutral principal and routes authorize
permissions rather than cookie presence. The authenticated `viewer` and `user`
roles are available through proxy authentication; persistent user management and
native OIDC remain future work; see the
[authentication and authorization model](../docs/content/server/authentication-authorization.md).

## Deployment

### Docker (recommended)

Use the [published image](https://github.com/konoe-akitoshi/shumoku/pkgs/container/shumoku)
(`ghcr.io/konoe-akitoshi/shumoku`). The included Compose file pulls that image:

```bash
cd apps/server
docker compose up -d
```

`compose.yaml` persists data in the `shumoku-data` volume:

```yaml
services:
  shumoku:
    image: ghcr.io/konoe-akitoshi/shumoku:${SHUMOKU_VERSION:-latest}
    ports:
      - "${SHUMOKU_PORT:-8080}:8080"
    volumes:
      - shumoku-data:/data
    restart: unless-stopped

volumes:
  shumoku-data:
```

```bash
docker compose up -d            # start
docker compose down             # stop
docker compose logs -f          # logs
docker compose pull             # fetch the configured release
docker compose up -d            # recreate after an upgrade
```

### Kubernetes (Helm)

A Helm chart is available as an OCI artifact in GitHub Container Registry:

```bash
helm upgrade --install shumoku oci://ghcr.io/konoe-akitoshi/charts/shumoku \
  --version 0.3.1-beta.1
```

### Systemd (Linux)

Requires Git, plus Node.js and pnpm at the versions in `mise.toml` (`mise install` in
the clone installs both).

```bash
git clone https://github.com/konoe-akitoshi/shumoku.git /opt/shumoku
cd /opt/shumoku/apps/server
make setup

sudo cp "$(mise which node 2>/dev/null || command -v node)" /usr/local/bin/node   # the service does not see mise

sudo cp scripts/shumoku.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now shumoku
```

Manage with `systemctl status|restart|stop shumoku` and `journalctl -u shumoku -f`. To update: `git pull && make setup && sudo systemctl restart shumoku`.

### Manual

```bash
cd apps/server
make setup
make start                                  # or: DATA_DIR=/path PORT=8080 make start
```

### Reverse proxy & HTTPS

The server speaks plain HTTP — terminate TLS at a reverse proxy when exposing
it on a domain. Caddy (recommended — auto-HTTPS, no tuning needed):

```caddyfile
shumoku.example.com {
    reverse_proxy 127.0.0.1:8080
}
```

Or nginx (TLS via e.g. `certbot --nginx`):

```nginx
server {
    listen 80;
    server_name shumoku.example.com;

    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_read_timeout 300s;   # SNMP syncs stay quiet for minutes
    }
}
```

### Backup & restore

```bash
# Docker
docker compose cp shumoku:/data/shumoku.db ./backup.db    # backup
docker compose cp ./backup.db shumoku:/data/shumoku.db    # restore

# Systemd
cp /var/lib/shumoku/shumoku.db ./backup.db
```

## License

AGPL-3.0-only — part of the [Shumoku](https://github.com/konoe-akitoshi/shumoku) monorepo. For commercial licensing, contact contact@shumoku.dev.
