# Docs deployment

## Machine-readable discovery

The Docs build prerenders `sitemap.xml`, a concise `/llms.txt`, scoped
language/product/Server-version indexes, and a `.md` mirror for each canonical
documentation page (for example `/ja/library.md`) as SvelteKit endpoints. Each
canonical route colocates a `source.ts` gathered by `src/lib/server/pages.ts`,
so HTML routes and machine-readable outputs share one source per route: document
mirrors come from the Markdown sources and reference mirrors come from the same
generated JSON models as the reference components, not from independently
maintained summaries. HTML advertises its Markdown alternate. Redirects and
noindex recovery pages are excluded.

Server versions remain separate; `next` is never labelled as stable. No combined
all-version context dump is generated. Library/CLI track current source. These
files help retrieval tools; they do not guarantee AI citations or search ranking.
Existing crawler policy remains unchanged. Check the Cloudflare/WAF bot policy
separately if a specific crawler cannot retrieve otherwise public pages.

The public Website is a separate repository and deployable unit, configured from its own
repository root. Docs is configured from this repository root, so that Cloudflare Pages finds
the Pages Function in `functions/`.

| Unit | Root directory | Build command | Output | Purpose |
| --- | --- | --- | --- | --- |
| Website | [`shumoku-dev/shumoku-website`](https://github.com/shumoku-dev/shumoku-website) | `pnpm run build` | `.vercel/output` | SvelteKit homepage and Playground; compatibility routes |
| Docs | repository root | `pnpm exec vp run -t @shumoku/docs#build` | `apps/docs/dist` | Fully static SvelteKit documentation and search indexes |

Install Docs dependencies from this repository root with `pnpm install --frozen-lockfile`.
The Website installs from its own repository. Give each deployment its own cache and
environment-variable scope; Docs does not require the Website's runtime variables.

## Hosting decision (2026-09-06)

- Website: the existing Vercel `shumoku-docs` project, reconnected to
  `shumoku-dev/shumoku-website` at its repository root. The project name is historical.
- Docs: Cloudflare Pages `shumoku-docs`, with custom domain `docs.shumoku.dev`.
- Docs production branch: `main` (the website/docs split has been merged).
- Cloudflare root: repository root; output: `apps/docs/dist`.
  Build command: `pnpm install --frozen-lockfile && pnpm exec vp run -t @shumoku/docs#build`.
  The toolchain follows the repository. Cloudflare installs Node.js from `.node-version`; leave
  `NODE_VERSION` unset in the dashboard. Set `PNPM_VERSION` to any pnpm 12: it switches to the
  version in `packageManager`, so the setting needs no change when `packageManager` moves.
  Cloudflare's default pnpm 10 cannot make that switch. `scripts/toolchain-versions.test.ts` checks
  `.node-version` and `packageManager` against `mise.lock`.
  `vp run -t` builds the workspace dependencies before the Docs. The `server-docs` task, which
  reads GitHub Releases when `SHUMOKU_DOCS_SERVER_RELEASES=github`, is not cached and receives
  every variable the dashboard sets. The `build` task after it is cached: it receives only
  `SHUMOKU_DOCS_COMMIT` and `CF_PAGES_COMMIT_SHA`, which are part of its cache key, and the
  variables `vp run` passes by default. A new variable the build reads must be added to the task
  in `apps/docs/vite.config.ts`.
  The pages link to the GitHub source at `CF_PAGES_COMMIT_SHA`, which Cloudflare Pages sets to the
  commit it builds; `SHUMOKU_DOCS_COMMIT` overrides it. The build does not read git, so a build
  without either links to `main`.

- Bootstrap publication uses `next`. Existing Server releases do not yet have docs
  artifacts. Enable GitHub release discovery only after a release provides one;
  never relabel working-tree docs as a published Server release.
- Changing Vercel's root affects future builds, not the already-serving deployment.

Docs uses SvelteKit `trailingSlash: 'never'`, which writes `path.html` files, and
extensionless URLs without trailing slashes. Cloudflare Pages serves these directly;
directory output would add a redirect to every navigation. The layout normalizes the
build-time `.html` pathname for navigation, language/version switching, and search
result URLs. The SvelteKit client router moves between pages without full browser
reloads, fetching each page's `__data.json`. Visible sidebar links load their page's
code on viewport entry; internal links load the page's data on hover/focus. The pages
inline their CSS, and the head preloads no JavaScript, so a slow connection paints the
page before the client loads. No transition animation is added to delay reading.

### Recovery from pre-migration redirect caches

The earlier directory build permanently redirected `/path` to `/path/`; file
output redirects in the opposite direction. Returning browsers may cache the old
308 and loop even though a fresh browser works. Do not reverse this URL policy
again or add another redirect as a workaround.

Open `https://docs.shumoku.dev/recover` directly in the affected browser. Its
`Clear-Site-Data: "cache"` header requests clearing only this origin's HTTP cache,
not cookies or storage. The page is outside ClientRouter, not linked for prefetch,
and uses `no-store`. If the browser does not support cache clearing, clear cached
files manually. This is a recovery step, not a header to apply to every page.
Cloudflare cache purges do not clear redirects stored in visitors' browsers.

## Vercel preview (optional alternative for Docs)

Create a separate Vercel project with `apps/docs` as its Root Directory. The
committed `vercel.json` installs the monorepo from the repository root, builds
the SvelteKit site and its search indexes, and serves `dist`. Keep “Include source files outside of the
Root Directory in the Build Step” enabled because reference generation reads
`libs/` and `apps/server/`.

Before attaching a production domain, verify both locales, search, the
Core and Server indexes, the YAML example, and the Server topology guide on the
preview URL. Preview builds need no environment variables and publish the current
Server source under `/en/server/next` and `/ja/server/next`.

Production builds set `SHUMOKU_DOCS_SERVER_RELEASES=github`. The build then reads
public GitHub Releases, downloads the digest-verified `server-docs-X.Y.Z.json`
assets, and retains every release with a documentation artifact (including betas).
Releases predating documentation artifacts are skipped. Beta-only repositories are
supported. Release discovery is paginated; old version URLs do not expire as new
versions are published. `SHUMOKU_DOCS_STABLE_VERSIONS` is no longer used.
The default entry prefers stable, then beta, then local next. Rebuild Docs after
publishing a release to update the static version list.
New artifacts include localized navigation snapshots. Existing artifacts without
snapshots retain the legacy navigation fallback. Version switching preserves the
guide/page ID or API/plugin identifier when available, otherwise opens the version home.
Documentation asset uploads refuse to overwrite an existing release asset.
Identical uploads succeed on retry; differing bytes fail without replacing the asset.
After publication, the release workflow calls the optional `DOCS_DEPLOY_HOOK`
repository secret. Configure it with the Docs project's Cloudflare Pages Deploy Hook during
deployment migration, targeting the production branch. Without it the workflow
emits a notice and an explicit rebuild is still required.
CI builds next with stable, archived stable, and beta fixtures without network access, by
running `pnpm run docs:check` with `SHUMOKU_DOCS_SERVER_RELEASES=fixtures`. Then
`pnpm --dir apps/docs run check:versions` checks the version switch and internal links in that build.
Use `GITHUB_TOKEN` only when the unauthenticated GitHub API rate limit is too low.
Release assets are produced by `server-release.yml`; production never presents
the current `main` checkout as `latest`.

## Cloudflare Pages

One Pages Function (`functions/[[path]].ts` at the repository root) runs for the home page
and for the unprefixed form of each top-level section (`/library/yaml`, `/server`). It sends
the visitor to their language with a 307 when the page exists there, and leaves an unknown
path a 404; it looks the localized page up first, so it never redirects to a 404. A URL that
names its language (`/en/...`, `/ja/...`) is never redirected: Google advises against moving
a reader from one language version to another, and its crawler names no language, so it
reads the English page behind an unprefixed link.

`src/routes/_routes.json/+server.ts` prerenders `dist/_routes.json` from the canonical sections and
legacy redirect prefixes, so only those paths invoke the Function; localized documents, search and
assets remain static. Do not add a blanket `/*` invocation. `routes/404` builds the top-level
`404.html`: without it Pages answers an unknown path with the root `index.html` and status 200. It
has no client (`csr = false`), so the client router does not take over the missing URL.
The static root page is a browser-language fallback for local previews or
Pages fail-open behavior, with explicit language links when JavaScript is disabled.

Language preference is shared with the website through the non-sensitive
`shumoku_language` cookie on `shumoku.dev`. Explicit language URLs always win;
only manual language selection saves a preference. The entry prefers that cookie,
then weighted `Accept-Language`, then English. Redirects are private/no-store.
Preview and localhost cookies are host-only. Clearing the preference restores
browser-language detection; no IP/geolocation or automatic per-page redirects are used.

Use the repository-root build settings above so workspace packages are available
before the build. `static/_headers` carries the static cache and security
headers.

The project name, production domain, DNS, and credentials are owner decisions and
are deliberately not committed here. Website deployment and rollback procedures live in
[`docs/operations/deployment.md`](https://github.com/shumoku-dev/shumoku-website/blob/main/docs/operations/deployment.md).

## Cutover checklist

1. Run `pnpm run docs:check` at the commit being deployed.
2. Accept the Cloudflare Pages deployment, including a mobile-width pass.
3. Attach `docs.shumoku.dev` and verify TLS and cache headers.
4. Apply redirects from the website only for rows marked `ready` in
   `apps/docs/migration.routes.json`.
5. Pending/partial routes retain their original MDX under `apps/docs/legacy-content`
   and temporarily link to GitHub. Review this behavior before website promotion;
   do not mark these rows `ready` until the content has actually migrated.
