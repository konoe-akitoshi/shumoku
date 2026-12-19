# syntax=docker/dockerfile:1.4

# ============================================
# Build stage
# ============================================
# The build installs with pnpm on Node.js. The versions here and in the production stage
# follow mise.lock; scripts/toolchain-versions.test.ts checks them.
FROM node:26.14.0-bookworm-slim@sha256:c54438ba7af5c051f986abcbd084d07111a0c442343f3c27941806a4dddcb57c AS builder

RUN npm install -g pnpm@12.25.1

ARG SHUMOKU_VERSION=dev
ARG SHUMOKU_CHANNEL=development
ENV SHUMOKU_VERSION=$SHUMOKU_VERSION
ENV SHUMOKU_CHANNEL=$SHUMOKU_CHANNEL

WORKDIR /app

# --- Dependency layer -------------------------------------------------------
# Copy ONLY manifests first so `pnpm install` caches independently of source
# edits: a code-only change no longer busts the install layer. Keep this list in
# sync with the source COPY below — a new workspace needs its package.json added
# here for pnpm to resolve the workspace graph.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml vite.config.ts tsconfig.base.json ./
COPY libs/@shumoku/core/package.json ./libs/@shumoku/core/
COPY libs/@shumoku/catalog/package.json ./libs/@shumoku/catalog/
COPY libs/@shumoku/renderer/package.json ./libs/@shumoku/renderer/
COPY libs/@shumoku/renderer-png/package.json ./libs/@shumoku/renderer-png/
COPY libs/@shumoku/plugin-sdk/package.json ./libs/@shumoku/plugin-sdk/
COPY libs/plugins/arista-cv-cue/package.json ./libs/plugins/arista-cv-cue/
COPY libs/plugins/aruba-instant-on/package.json ./libs/plugins/aruba-instant-on/
COPY libs/plugins/grafana/package.json ./libs/plugins/grafana/
COPY libs/plugins/huawei-nce-campus/package.json ./libs/plugins/huawei-nce-campus/
COPY libs/plugins/newrelic/package.json ./libs/plugins/newrelic/
COPY libs/plugins/netbox/package.json ./libs/plugins/netbox/
COPY libs/plugins/network-scan/package.json ./libs/plugins/network-scan/
COPY libs/plugins/prometheus/package.json ./libs/plugins/prometheus/
COPY libs/plugins/zabbix/package.json ./libs/plugins/zabbix/
COPY apps/server/package.json ./apps/server/
COPY apps/server/api/package.json ./apps/server/api/
COPY apps/server/web/package.json ./apps/server/web/

# --ignore-scripts: containers don't need git hooks, so skip lifecycle scripts
# (e.g. the root `prepare`, which installs them). Avoids running JS that isn't needed for the build.
RUN --mount=type=cache,target=/pnpm/store \
    pnpm install --frozen-lockfile --ignore-scripts --store-dir /pnpm/store

# Declared after the install: they change on every commit, and every RUN after them misses
# the cache when they change.
ARG SHUMOKU_COMMIT=unknown
ARG SHUMOKU_BUILD_DATE=unknown
ENV SHUMOKU_COMMIT=$SHUMOKU_COMMIT
ENV SHUMOKU_BUILD_DATE=$SHUMOKU_BUILD_DATE

# --- Source layer -----------------------------------------------------------
# Copied AFTER install so source-only changes reuse the cached dependency layer.
COPY assets/ ./assets/
COPY libs/@shumoku/core/ ./libs/@shumoku/core/
COPY libs/@shumoku/catalog/ ./libs/@shumoku/catalog/
COPY libs/@shumoku/renderer/ ./libs/@shumoku/renderer/
COPY libs/@shumoku/renderer-png/ ./libs/@shumoku/renderer-png/
COPY libs/@shumoku/plugin-sdk/ ./libs/@shumoku/plugin-sdk/
COPY libs/plugins/ ./libs/plugins/
COPY apps/server/ ./apps/server/

# Resolve symlinks in static/ (Docker COPY may not follow cross-directory symlinks)
RUN cd apps/server/web/static && \
    for f in *; do [ -L "$f" ] && cp --remove-destination "$(readlink -f "$f")" "$f" || true; done

# Build library packages (`vp run` handles dependency order). The task cache
# mount lets unchanged packages hit Vite+'s local cache across builds.
RUN --mount=type=cache,target=/app/node_modules/.vite/task-cache \
    pnpm exec vp run --filter @shumoku/core --filter @shumoku/catalog --filter @shumoku/renderer --filter @shumoku/renderer-png --filter @shumoku/plugin-sdk --filter './libs/plugins/**' build

# Build API server (tsc)
WORKDIR /app/apps/server/api
RUN pnpm run build

# Build web UI
WORKDIR /app/apps/server/web
RUN pnpm run build

# Bundle server into single file
WORKDIR /app/apps/server/api
RUN node build-bundles.js

# Preserve the exact installed dependency graph for external runtime packages.
# jsdom needs sibling worker/resource files; resvg and argon2 need their native N-API modules.
RUN node scripts/materialize-runtime.js

# ============================================
# Production stage - Node.js runtime
# ============================================
FROM node:26.14.0-bookworm-slim@sha256:c54438ba7af5c051f986abcbd084d07111a0c442343f3c27941806a4dddcb57c

ARG SHUMOKU_VERSION=dev
ARG SHUMOKU_COMMIT=unknown
ARG SHUMOKU_BUILD_DATE=unknown
ARG SHUMOKU_CHANNEL=development

# Metadata
LABEL org.opencontainers.image.title="Shumoku"
LABEL org.opencontainers.image.description="Network topology visualization server"
LABEL org.opencontainers.image.source="https://github.com/konoe-akitoshi/shumoku"
LABEL org.opencontainers.image.version=$SHUMOKU_VERSION
LABEL org.opencontainers.image.revision=$SHUMOKU_COMMIT
LABEL org.opencontainers.image.created=$SHUMOKU_BUILD_DATE

WORKDIR /app

# Take Debian's security updates the base image does not have yet, install curl for the
# health check, and remove npm, which the server does not run
RUN apt-get update && apt-get upgrade -y \
    && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/* \
    && rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx

# Create non-root user (use existing group if GID 1000 exists)
RUN getent group 1000 || groupadd --gid 1000 shumoku \
    && (getent passwd 1000 || useradd --uid 1000 --gid 1000 --shell /bin/sh --create-home shumoku)

# Copy bundled server + the derivation Worker (spawned at runtime via
# `new Worker(url)`, so it ships as a sibling bundle, not inlined)
COPY --from=builder /app/apps/server/api/dist/bundle.js ./server.js
COPY --from=builder /app/apps/server/api/dist/derive-worker.js ./derive-worker.js
# The external-plugin sandbox loads its engine, native extensions and guest
# prelude next to server.js too (SANDBOX_RUNTIME_ASSETS in quickjs-vm.ts;
# scripts/runtime-assets.test.ts checks this list stays complete).
COPY --from=builder /app/apps/server/api/dist/guest-prelude.js ./guest-prelude.js
COPY --from=builder /app/apps/server/api/dist/quickjs.wasm ./quickjs.wasm
COPY --from=builder /app/apps/server/api/dist/url.so ./url.so
COPY --from=builder /app/apps/server/api/dist/encoding.so ./encoding.so
COPY --from=builder /app/apps/server/api/dist/headers.so ./headers.so
COPY --from=builder /app/runtime-node_modules ./node_modules

# Copy web UI build
COPY --from=builder /app/apps/server/web/build ./web/build

# Create data directory with correct ownership
RUN mkdir -p /data && chown -R 1000:1000 /data /app

# Environment
ENV DATA_DIR=/data
ENV PORT=8080
ENV HOST=0.0.0.0
ENV SHUMOKU_VERSION=$SHUMOKU_VERSION
ENV SHUMOKU_COMMIT=$SHUMOKU_COMMIT
ENV SHUMOKU_BUILD_DATE=$SHUMOKU_BUILD_DATE
ENV SHUMOKU_CHANNEL=$SHUMOKU_CHANNEL
ENV SHUMOKU_DEPLOYMENT=docker

# Switch to non-root user
USER 1000

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD curl -f http://127.0.0.1:8080/api/health || exit 1

# --use-env-proxy: fetch follows HTTP_PROXY / HTTPS_PROXY / NO_PROXY, as it did on Bun.
CMD ["node", "--use-env-proxy", "server.js"]
