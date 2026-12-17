---
id: server.api-access
title: Authentication, APIs, and shared access
description: Understand access boundaries for management APIs, sharing, webhooks, and WebSocket.
locale: en
canonicalLocale: ja
slug: server/api-access
status: stable
audience: operator
owner: server
canonicalDigest: 9497f04eb056aa57eb998c8438c51a28a6830dd81a1f02173e41986d0fe217e6
related:
  - /en/reference/server
---

Protected APIs require an authenticated principal with the appropriate permissions, resolved from a local session, an API token, or opt-in trusted proxy headers. Workspace reads require `workspace:read`, mutations require `workspace:write`, and data-source configuration, settings, and administrator diagnostics require `admin:manage`. Exceptions are the health check, token-scoped share routes, and secret-authenticated webhooks. See the [generated Server API](/en/reference/server) for individual requests and responses.

## Bootstrap authentication

A fresh Server bound beyond loopback refuses to start without an administrator secret. Prefer an owner-readable file through `SHUMOKU_BOOTSTRAP_ADMIN_PASSWORD_FILE`. Browser-driven setup through `SHUMOKU_ALLOW_WEB_SETUP` is for loopback development only.

`DEMO_MODE` seeds sample data; it does not enable anonymous access.

## Reverse-proxy SSO

See [installation](/en/guides/server/installation) for the proxy trust boundary and environment variables. Proxy mode is exclusive: local login, setup, password changes, cookies and development bearer credentials cannot grant access (API tokens still can) while it is enabled. The bootstrap administrator secret remains required for initial setup.

`GET /api/auth/status` reports `authMethod: proxy` and a `proxy:`-prefixed subject. Without a role header, the default is `viewer`; with a role header, missing or unrecognized groups are denied. Multiple groups grant the highest mapped role. A denied request to a protected API receives 401; an authenticated identity without the required permission receives 403.

Sign out through the organization's authentication provider. Shumoku's logout endpoint only clears local sessions. For emergency local login, restrict network access, disable proxy mode, and restart. Clients that exhaustively decode `authMethod` must support `proxy` before enabling this mode.

## API tokens

Terraform, CI and scripts send an API token as `Authorization: Bearer`; an administrator issues it under "API Tokens" on the Settings page. The token is shown once, when it is issued, and the Server stores only its hash. It has the role chosen when it was issued (`viewer` / `user` / `admin`). Give it an expiry and revoke it when it is no longer needed. Send it only to a Server served over HTTPS. A password change revokes sessions only; API tokens stay. Revoke each token you suspect has leaked.

API tokens stay valid in proxy mode and do not depend on any header the proxy sets. Give API token requests a route that skips the proxy's authentication, so they are not redirected to the SSO login. That route must still remove the identity headers a client sends (the user, email and role headers you configured; by default `X-Auth-Request-User` and `X-Auth-Request-Email`). On a route that keeps them, a request with an `Authorization` that is not an API token and a forged identity header is accepted as that identity.

## Development API automation

`pnpm run dev:server` creates an ephemeral loopback-only credential. Use the wrapper without displaying or copying the credential.

```bash
pnpm run dev:server:request -- GET /api/topologies
```

This route is available only in development on loopback. Production automation uses API tokens. The development bearer credential is ignored in proxy mode.

## Sharing and webhooks

A topology or dashboard share token grants read-only access scoped to that resource. It cannot enumerate unrelated management resources. Revoke unused tokens from the corresponding settings screen.

Prefer the `X-Webhook-Secret` header for webhooks. A query parameter may be recorded in access logs.

## WebSocket

`/ws` requires a local session or trusted proxy identity, an allowed Origin, and `workspace:read`. Proxy mode uses the same identity resolution as HTTP and ignores local cookies. Authorization is checked on connection; an existing socket retains its principal until disconnected. Forward WebSocket upgrades through a reverse proxy. The message contract currently remains in Server source and will be extracted into a dedicated reference later.
