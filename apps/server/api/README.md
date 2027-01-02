# @shumoku/server-api

HTTP + WebSocket API for the Shumoku [server](../README.md). Node.js + [Hono](https://hono.dev), with an SQLite store and the data-source plugin loader. In production it also serves the built [web UI](../web).

## Run

From the repo root (recommended — starts API + web together):

```bash
pnpm run dev:server
```

Or just the API, from here:

```bash
cd apps/server/api
pnpm run dev      # API only, session authentication, → :8080
pnpm run start    # production
pnpm run build
```

For development automation, use the server-level launcher instead. It binds the
API to loopback, creates an ephemeral Bearer credential, and removes it when the
API exits:

```bash
# From the repo root
pnpm run dev:server
pnpm run dev:server:request -- GET /api/topologies
```

The direct API command does not create an automation credential. See the
[API reference](../docs/api.en.mdx#development-automation) for the authentication
and security boundaries.

Scripts: `dev`, `start`, `build`, `typecheck`, `lint`, `format`, and tests (`test`, `test:unit`, `test:db`).

The plugin sandbox reads its guest prelude from `dist/guest-prelude.js` and never bundles it at run
time. `build`, `dev`, `pnpm run dev:server` and the tests write it first with
`build-guest-prelude.js`; `start` needs a `build` first. `dev`'s `--watch` doesn't rebuild it, so
restart `dev` after editing `src/plugins/sandbox/guest-prelude-entry.ts`.

## Layout

- `src/index.ts` — entry point
- `src/server.ts` — composition root: Hono app, static serving, schedulers, and WebSocket
- `src/app/services.ts` — explicit dependencies injected into migrated route modules
- `src/modules/*` — feature-local OpenAPI routes and runtime schemas
- `src/openapi/*` — shared contract, error, and security definitions
- `src/middleware/*` — cross-cutting HTTP middleware, including session and dev Bearer auth
- `src/services/*` — application and domain services used by routes and background jobs
- `src/db/*` — SQLite access, schema, and ordered migrations
- `src/observation/*` — multi-source network resolution (`resolveNetwork`), discovery policy, metrics binding, and Server observation types (`ObservedModel`, `EntityId`)
- `src/discovery/*` — SNMP/LLDP deep-read infrastructure
- `src/plugins/loader.ts` — discovers bundled plugins and calls each one's `register(pluginRegistry)`
- `src/config.ts` — reads `PORT` / `HOST` / `DATA_DIR`; SQLite lives at `$DATA_DIR/shumoku.db` (default `apps/server/data`; the Docker image sets `/data`)
- `test/*` — SQLite integration tests; they and the colocated `*.test.ts` files run on Vitest

`GET /api/openapi.json` serves the authenticated OpenAPI 3.1 document. From the
repository root, inspect it without handling the development credential directly:

```bash
pnpm run dev:server:request -- GET /api/openapi.json
pnpm run dev:server:request -- GET /api/admin/status
```

The OpenAPI document is the authoritative contract for every HTTP API route, including
topology rendering, mappings, source attachment, discovery, sharing, and webhooks.

The repository commits a deterministic contract. Regenerate it after changing a route schema:

```bash
# From the repository root
pnpm run openapi:generate
pnpm run openapi:check
```

This updates `apps/server/api/openapi.json`. Server typechecking runs `openapi:check`, so a
stale document fails CI.

The web client calls the API through Hono's RPC client (`hc<AppType>`), typed from the routes
themselves: `@shumoku/server-api/client` exports `AppType` (`src/openapi/client.ts`). A route
reaches `AppType` only if its module returns the chained app
(`return app.openapi(a, ...).openapi(b, ...)`) and `src/openapi/document.ts` mounts it with
`.route()` in the chain; a route registered as a separate statement is served but untyped in
the client.

The API integration test fails when any HTTP route is missing from the generated
contract. New endpoints belong in a feature-local `src/modules/*` OpenAPI router.

See the [server README](../README.md) for the full endpoint list, environment variables, and deployment.

## License

AGPL-3.0-only. For commercial licensing, contact contact@shumoku.dev.
