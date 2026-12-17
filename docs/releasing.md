# Releasing Shumoku

Shumoku has independent release streams. A version belongs to one product or
package; there is no monorepo-wide Shumoku version.

| Stream | Source of truth | Stable | Beta |
|--------|-----------------|--------|------|
| npm libraries and CLI | each `package.json` | npm `latest` | npm `beta` snapshot |
| Server | `apps/server/package.json` | `server-vX.Y.Z` | `server-vX.Y.Z-beta.N` |
| Editor | `apps/editor/package.json` | Vercel Production + `editor-vX.Y.Z` | Vercel Preview + `editor-vX.Y.Z-beta.N` |
| Docs | deployed from `main` | no product version | pull-request preview |

## npm Libraries And CLI

npm gets two packages, `@shumoku/renderer` and `@shumoku/cli`, with independent versions
managed by Changesets. Every other workspace package is private: the renderer publishes core
inside it, and the CLI bundles core and the renderers.

```bash
pnpm run changeset
```

A changeset names only those two. A change to a private package one of them carries is released
through it: a change to core names both, a change to `@shumoku/renderer-png` names the CLI. The
CI `changeset` job checks this with `scripts/bundled-release.ts`, because `changeset status` skips
private packages. A change that needs no release adds `pnpm exec changeset add --empty`.

Merging the Changesets release PR publishes affected packages under npm's
`latest` dist-tag. Package-specific Git tags such as
`@shumoku/renderer@0.3.2` are created, but npm releases do not create GitHub
Releases.

The CLI is installed independently from the `@shumoku/renderer` library:

```bash
npx @shumoku/cli render network.yaml -o network.svg
```

### Release Workflow Compatibility

The npm workflows use Changesets CLI v3 with Action v2.1.2 and Node.js 24.
After Changesets creates or updates its release PR, the Release workflow dispatches
CI and Server container validation on `changeset-release/main`. This uses the
built-in `GITHUB_TOKEN` with `actions: write`; no extra token or empty commit is
needed. Dispatched validation never publishes packages or Server images. npm
publication still requires merging the release PR into `main`.
Release commands run on the toolchain in `mise.toml` (Node.js and pnpm), the same
versions CI installs with `jdx/mise-action`. The Action, CLI, and workflow
inputs are validated together in `scripts/release-workflow.test.ts`. Review that
contract before changing the pinned Action revision.

Both stable and beta publishing write an npm registry entry to `~/.npmrc` that
reads the token from `NODE_AUTH_TOKEN` at publish time. `changeset publish` packs
and publishes each package with `pnpm`. The stable Action receives `github-token` explicitly and
uses v2 inputs (`version-script`, `publish-script`, `pr-title`, `commit-message`,
and `create-github-releases`). The publish script preserves `CHANGESETS_OUTPUT`,
which v2 uses to discover package tags. npm GitHub Releases remain disabled.

PR CI runs the real CLI against temporary pnpm workspaces to verify stable
versioning, independent package versions, private-product exclusion, beta
snapshots, empty changesets, invalid changesets, and the Action's tag output.
These tests do not publish packages. Changesets' own formatting is disabled;
repository formatting remains managed by Oxfmt.

CLI v3 returns exit code 1 from `version` if there are no changesets. The stable
Action selects its version/publish path itself. The beta workflow reads the CLI
release plan and skips versioning, building, and publishing when there are no
pending releases, including empty changesets. Invalid release plans still fail.

### What A Stable Publish Needs

These each stopped a release once (core 0.5.0, November 2026):

- **No workspace package in what is published.** A published package that depends on
  `workspace:*` as written cannot be installed (`@shumoku/renderer` 0.1.5 and the NetBox and
  Zabbix plugins 0.2.30 went out that way, when the repository used Bun and npm published the
  manifest unchanged). The two published packages name workspace packages only in
  `devDependencies` and carry them: the CLI bundles them, and `@shumoku/renderer` publishes
  `pack/` (`publishConfig.directory`), which `scripts/pack.ts` assembles from `dist/` with core's
  build as `dist/core/`. `build:packages`, which both release workflows run before publishing,
  assembles it. The renderer therefore declares core's own dependencies. Checked by
  `scripts/release-workflow.test.ts`, which also fails when a dependency on a workspace package is
  installed from npm instead.
- **No changeset for a private package.** `privatePackages.version` is `false`, so a changeset
  naming a private package is never consumed. The Action then keeps opening an empty release PR
  instead of publishing. Checked by the same test.
- **A version that npm does not have yet.** `changeset publish` skips a version that already
  exists on npm, without failing. `@shumoku/renderer` had an older 0.2.x line, so a new 0.2.0
  was skipped. Look at `npm view <name> versions` before choosing a version for a package with
  history (#862 tracks a check).
- **A token that covers every package.** `NPM_TOKEN` must be allowed to publish
  `@shumoku/renderer` and `@shumoku/cli`. A package outside the token fails with `E404` or
  `E403` on `PUT`.
- **The CLI with the libraries it bundles.** `@shumoku/cli` builds core and the renderers into
  its own file (they are its `devDependencies`), so a release of those libraries does not reach
  the CLI unless the CLI is released too. core 0.6.0 went out with the CLI still carrying core
  0.5.0. A changeset that releases `@shumoku/renderer` names `@shumoku/cli` as well (checked by
  the same test), and a change to core or `@shumoku/renderer-png` names the packages carrying it
  (checked by `scripts/bundled-release.ts`).

A publish that stops part way leaves the packages before the failure on npm. Fix the cause and
re-run the failed Release run: packages already on npm are skipped, and the rest publish. A
new version can take a minute to appear in `npm view` and installs.

### npm Beta

Run the **Release npm Beta** workflow manually on a branch that contains
changeset files. It creates ephemeral versions such as
`0.0.0-beta-20260614123000` and publishes only the affected packages under the
`beta` dist-tag:

```bash
npm install @shumoku/renderer@beta
npx @shumoku/cli@beta render network.yaml -o network.svg
```

Snapshot versions are never committed and never update npm's `latest` tag.

## Product Version Command

Server and Editor versions may be stable or numbered beta versions:

```bash
pnpm run version:server 0.2.0-beta.1
pnpm run version:editor 0.2.0-beta.1
pnpm run version:products:check
```

The Server command also synchronizes the Helm chart and server versions in
`apps/server/README.md` and `apps/docs/content/server/helm-chart.md`. `pnpm-lock.yaml` does not
record workspace versions, so it does not change. API and web implementation
workspaces remain at `0.0.0`.

## Shumoku Server

Server release tags are product-qualified:

Prepare the version in a pull request:

```bash
# Use X.Y.(Z+1)-beta.1 after X.Y.Z has become stable. Never publish another
# X.Y.Z-beta.N after X.Y.Z.
pnpm run version:server 0.2.0-beta.1
git add apps/server/package.json apps/server/chart/shumoku/Chart.yaml apps/server/README.md apps/docs/content/server/helm-chart.md
git commit -m "chore(server): release 0.2.0-beta.1"
```

Merging the version pull request is the release action. The Server Release
workflow detects the version change on `main`, verifies that it is newer than
every existing Server release, creates the annotated tag, and publishes the
container image, Helm chart, and GitHub Release. No separate dispatch or
deployment approval is required.

The workflow verifies that the generated tag matches `apps/server/package.json`
and remains newer than every existing Server release. Do not create Server
release tags by hand. If publishing fails after the tag is created, rerun the
failed Server Release workflow from GitHub Actions.

| Release | GHCR tags changed | GitHub Release |
|---------|-------------------|----------------|
| Beta | `X.Y.Z-beta.N`, `beta`, `edge` | prerelease |
| Stable | `X.Y.Z`, `latest`, `edge` | stable release |

Pull requests and ordinary pushes to `main` build the image for verification
but do not publish it. A `main` push that changes the synchronized Server
version publishes that version. Stable releases never move `beta`, and beta
releases never move `latest`. `edge` moves on every release — stable or beta —
so it always points at the most recently published image (the bleeding-edge
channel); pin an immutable `X.Y.Z` / `X.Y.Z-beta.N` tag for reproducibility.

The running Server checks GitHub Releases whose tags begin with `server-v`.
Stable builds ignore beta releases. Beta builds can report a newer beta or the
eventual stable release.

### Test A Server Beta

Use a separate data volume because database migrations may make downgrade
testing unsafe:

```bash
docker run -d --name shumoku-beta -p 8081:8080 \
  -v shumoku-beta-data:/data \
  ghcr.io/konoe-akitoshi/shumoku:beta
```

For a reproducible test, replace `beta` with the immutable
`X.Y.Z-beta.N` tag.

## Shumoku Editor

The Editor is deployed by Vercel's Git integration. Branch pushes and pull
requests create Preview deployments; merging to `main` creates a Production
deployment at [editor.shumoku.dev](https://editor.shumoku.dev/).

### Test An Editor Beta

Create a branch, set a numbered beta version, and push it:

```bash
git switch -c release/editor-0.2.0-beta.1
pnpm run version:editor 0.2.0-beta.1
git add apps/editor/package.json
git commit -m "chore(editor): release 0.2.0-beta.1"
git push -u origin HEAD
```

Vercel adds the Preview URL to the commit and pull request. The Preview origin
has separate IndexedDB storage from Production, which keeps beta projects
isolated. After the Preview has passed testing, optionally record that exact
commit as a prerelease:

```bash
git tag -a editor-v0.2.0-beta.1 -m "Shumoku Editor 0.2.0-beta.1"
git push origin editor-v0.2.0-beta.1
```

The tag creates a GitHub prerelease. It does not trigger a second Vercel
deployment.

### Release The Editor

Change the version to stable in the same release pull request:

```bash
pnpm run version:editor 0.2.0
git add apps/editor/package.json
git commit -m "chore(editor): release 0.2.0"
git push
```

Merge only after the Vercel Preview and repository checks pass. Vercel deploys
the merge commit to Production. After the Production deployment succeeds, tag
that exact commit:

```bash
git switch main
git pull --ff-only
git tag -a editor-v0.2.0 -m "Shumoku Editor 0.2.0"
git push origin editor-v0.2.0
```

The tag creates the stable GitHub Release and provides an immutable source
reference for the Vercel deployment. The Editor home screen derives its channel
and commit from Vercel's system environment variables. Keep **Automatically
expose System Environment Variables** enabled in the Vercel project settings.

## Deployment Updates

Production should pin immutable tags:

```bash
SHUMOKU_VERSION=0.2.0 docker compose up -d

helm upgrade shumoku apps/server/chart/shumoku \
  --set image.tag=0.2.0
```

The Server Settings page reports its running version, commit, build timestamp,
latest relevant release, and deployment-specific update guidance. Update checks
are cached for six hours. Set `SHUMOKU_UPDATE_CHECK=off` for offline
installations.
