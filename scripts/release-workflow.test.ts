import { globSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, test } from 'vitest'
import { parseAllDocuments, parse as parseYaml } from 'yaml'
import manifest from '../package.json'

interface ReleaseStep {
  name?: string
  if?: string
  run?: string
  id?: string
  uses?: string
  with?: Record<string, unknown>
  env?: Record<string, unknown>
}

const root = new URL('../', import.meta.url)
const workspacePatterns = (
  parseYaml(readFileSync(new URL('pnpm-workspace.yaml', root), 'utf8')) as { packages: string[] }
).packages

/** The workspace's package.json paths, relative to the repository root. */
function workspaceManifests(): string[] {
  const excluded = workspacePatterns
    .filter((pattern) => pattern.startsWith('!'))
    .map((pattern) => `${pattern.slice(1)}/package.json`)
  return workspacePatterns
    .filter((pattern) => !pattern.startsWith('!'))
    .flatMap((pattern) =>
      globSync(`${pattern}/package.json`, { cwd: fileURLToPath(root), exclude: excluded }),
    )
}

/** The `.changeset/*.md` files other than the README, relative to the repository root. */
function changesetFiles(): string[] {
  return globSync('.changeset/*.md', { cwd: fileURLToPath(root) }).filter(
    (file) => !file.endsWith('README.md'),
  )
}

const workflow = parseYaml(
  readFileSync(new URL('../.github/workflows/release.yml', import.meta.url), 'utf8'),
) as {
  on: Record<string, unknown>
  jobs: { release: { permissions: Record<string, string>; steps: ReleaseStep[] } }
}
const changesets = workflow.jobs.release.steps.find((step) => step.id === 'changesets')

describe('npm release workflow compatibility', () => {
  test('keeps the reviewed Action v2 and CLI v3 contract together', () => {
    // An action SHA is opaque: keep this independent of the workflow's version comment.
    // Review CLI and input compatibility before approving a different action revision.
    expect(changesets?.uses).toBe('changesets/action@ae32849d5ba541f9ae29e40e22a623bc13562f51')
    expect(manifest.devDependencies['@changesets/cli']).toMatch(/^\^3\./)
  })

  test('uses the v2 inputs and suppresses GitHub releases', () => {
    expect(changesets?.with).toEqual({
      // oxlint-disable-next-line eslint/no-template-curly-in-string -- literal GitHub Actions expression
      'github-token': '${{ secrets.GITHUB_TOKEN }}',
      'publish-script': 'pnpm run release',
      'version-script': 'pnpm run version-packages',
      'pr-title': 'chore: release packages',
      'commit-message': 'chore: release packages',
      'create-github-releases': false,
    })
    expect(changesets?.env?.GITHUB_TOKEN).toBeUndefined()
    // oxlint-disable-next-line eslint/no-template-curly-in-string -- literal GitHub Actions expression
    expect(changesets?.env?.NODE_AUTH_TOKEN).toBe('${{ secrets.NPM_TOKEN }}')
  })

  test('dispatches validation only after creating or updating a release PR', () => {
    expect(workflow.on).toEqual({ push: { branches: ['main'] } })
    expect(workflow.jobs.release.permissions.actions).toBe('write')
    const validation = workflow.jobs.release.steps.find(
      (step) => step.name === 'Validate release pull request',
    )
    expect(validation?.if).toBe("steps.changesets.outputs.pr-number != ''")
    expect(validation?.run?.trim().split('\n')).toEqual([
      'gh workflow run ci.yml --ref changeset-release/main',
      'gh workflow run server-release.yml --ref changeset-release/main',
    ])
    for (const filename of ['ci.yml', 'server-release.yml']) {
      const validationWorkflow = parseYaml(
        readFileSync(new URL(`../.github/workflows/${filename}`, import.meta.url), 'utf8'),
      ) as { on: Record<string, unknown> }
      expect(validationWorkflow.on).toHaveProperty('workflow_dispatch')
    }
  })

  test('keeps versioning separate from publishing', () => {
    // `changeset version` rewrites the `^X.Y.Z` ranges between published packages, and the
    // lockfile records those ranges, so the release PR refreshes the lockfile in the same commit.
    expect(manifest.scripts['version-packages']).toBe(
      'changeset version && pnpm install --lockfile-only',
    )
    expect(manifest.scripts.release).toBe('pnpm run build:packages && changeset publish')
  })
})

const beta = parseYaml(
  readFileSync(new URL('../.github/workflows/release-beta.yml', import.meta.url), 'utf8'),
) as { jobs: { publish: { steps: (ReleaseStep & { name?: string; if?: string })[] } } }

test('both release workflows install the mise.toml toolchain and configure npm authentication', () => {
  for (const steps of [workflow.jobs.release.steps, beta.jobs.publish.steps]) {
    const mise = steps.findIndex((step) => step.uses?.startsWith('jdx/mise-action@'))
    const auth = steps.findIndex((step) => step.name === 'Configure npm registry authentication')
    const install = steps.findIndex((step) => step.run === 'pnpm install --frozen-lockfile')
    expect(steps.some((step) => step.uses?.startsWith('actions/setup-node@'))).toBe(false)
    expect(mise).toBeGreaterThanOrEqual(0)
    expect(auth).toBeGreaterThan(mise)
    expect(install).toBeGreaterThan(auth)
    // The token is resolved from NODE_AUTH_TOKEN when publishing, never written to the file.
    // oxlint-disable-next-line eslint/no-template-curly-in-string -- literal npmrc environment reference
    expect(steps[auth]?.run).toContain('"//registry.npmjs.org/:_authToken=\\${NODE_AUTH_TOKEN}"')
  }
})

test('beta skips version, build, and publish without pending releases', () => {
  for (const name of ['Create snapshot versions', 'Build packages', 'Publish beta packages']) {
    const step = beta.jobs.publish.steps.find((step) => step.name === name)
    expect(step?.if).toBe("steps.pending.outputs.has-releases == 'true'")
  }
  const publish = beta.jobs.publish.steps.find((step) => step.name === 'Publish beta packages')
  // oxlint-disable-next-line eslint/no-template-curly-in-string -- literal GitHub Actions expression
  expect(publish?.env?.NODE_AUTH_TOKEN).toBe('${{ secrets.NPM_TOKEN }}')
})

// A published package names each workspace dependency as `workspace:^X.Y.Z`. `changeset publish`
// publishes with `pnpm publish`, which writes the range after `workspace:` into the published
// manifest. `workspace:*` would publish the exact version, and `workspace:^` the current one.
// When the repository used Bun, npm published `workspace:*` as written, and the package could not
// be installed (@shumoku/renderer 0.1.5 and the NetBox and Zabbix plugins 0.2.30).
test('a published package names its workspace dependencies by workspace range', () => {
  const workspaces = workspaceManifests()
  const names = new Set(
    workspaces.map(
      (file) => (JSON.parse(readFileSync(new URL(file, root), 'utf8')) as { name: string }).name,
    ),
  )
  const offenders: string[] = []
  for (const file of workspaces) {
    const pkg = JSON.parse(readFileSync(new URL(file, root), 'utf8')) as {
      name: string
      private?: boolean
      dependencies?: Record<string, string>
      peerDependencies?: Record<string, string>
      optionalDependencies?: Record<string, string>
    }
    if (pkg.private) continue
    for (const deps of [pkg.dependencies, pkg.peerDependencies, pkg.optionalDependencies]) {
      for (const [name, range] of Object.entries(deps ?? {})) {
        if (names.has(name) && !/^workspace:[~^]\d/.test(range)) {
          offenders.push(`${pkg.name} → ${name}@${range}`)
        }
      }
    }
  }
  expect(workspaces.length).toBeGreaterThan(5)
  expect(offenders).toEqual([])
})

// Private packages are never versioned (`privatePackages.version: false`), so a changeset that
// names one is never used up. The release action sees it as pending for ever and keeps opening an
// empty release pull request instead of publishing.
test('no changeset names a private package', () => {
  const privateNames = new Set(
    workspaceManifests()
      .map(
        (file) =>
          JSON.parse(readFileSync(new URL(file, root), 'utf8')) as {
            name: string
            private?: boolean
          },
      )
      .filter((pkg) => pkg.private)
      .map((pkg) => pkg.name),
  )
  const offenders: string[] = []
  for (const file of changesetFiles()) {
    const front = readFileSync(new URL(file, root), 'utf8').split('---')[1] ?? ''
    for (const line of front.split('\n')) {
      const name = line
        .split(':')[0]
        ?.trim()
        .replace(/^['"]|['"]$/g, '')
      if (name && privateNames.has(name)) offenders.push(`${file} → ${name}`)
    }
  }
  expect(privateNames.size).toBeGreaterThan(0)
  expect(offenders).toEqual([])
})

// A published package that names workspace packages in `devDependencies` builds them into its own
// bundle (the CLI does). A release of one of them does not reach it unless it is released too:
// core 0.6.0 went out with the CLI still carrying core 0.5.0. So whenever a pending changeset
// releases a package that such a bundle holds, directly or through its dependencies, a changeset
// releases the bundle as well.
test('a package that bundles workspace packages is released with them', () => {
  type Pkg = {
    name: string
    private?: boolean
    dependencies?: Record<string, string>
    devDependencies?: Record<string, string>
  }
  const packages = new Map<string, Pkg>()
  for (const file of workspaceManifests()) {
    const pkg = JSON.parse(readFileSync(new URL(file, root), 'utf8')) as Pkg
    packages.set(pkg.name, pkg)
  }
  const workspaceNames = (deps: Record<string, string> | undefined) =>
    Object.keys(deps ?? {}).filter((name) => packages.has(name))

  const released = new Set<string>()
  for (const file of changesetFiles()) {
    const front = readFileSync(new URL(file, root), 'utf8').split('---')[1] ?? ''
    for (const line of front.split('\n')) {
      const name = line
        .split(':')[0]
        ?.trim()
        .replace(/^['"]|['"]$/g, '')
      if (name) released.add(name)
    }
  }

  const bundles = [...packages.values()].filter(
    (pkg) => !pkg.private && workspaceNames(pkg.devDependencies).length > 0,
  )
  const offenders: string[] = []
  for (const bundle of bundles) {
    const held = new Set<string>()
    const queue = workspaceNames(bundle.devDependencies)
    while (queue.length > 0) {
      const name = queue.pop()
      if (name === undefined || held.has(name)) continue
      held.add(name)
      queue.push(...workspaceNames(packages.get(name)?.dependencies))
    }
    const moved = [...held].filter((name) => released.has(name))
    if (moved.length > 0 && !released.has(bundle.name)) {
      offenders.push(`${bundle.name} bundles ${moved.join(', ')}`)
    }
  }
  expect(bundles.map((pkg) => pkg.name)).toContain('@shumoku/cli')
  expect(offenders).toEqual([])
})

// pnpm links a dependency to the workspace copy only through the `workspace:` protocol. A plain
// `^X.Y.Z` on a workspace package is installed from npm without an error, and builds and tests
// run against the published version.
test('every dependency on a workspace package is linked to the workspace copy', () => {
  const names = new Set(
    workspaceManifests().map(
      (file) => (JSON.parse(readFileSync(new URL(file, root), 'utf8')) as { name: string }).name,
    ),
  )
  type Importer = Record<string, Record<string, { specifier: string; version: string }> | undefined>
  // pnpm-lock.yaml holds two documents: pnpm's own version, then the project's dependencies.
  const documents = parseAllDocuments(readFileSync(new URL('pnpm-lock.yaml', root), 'utf8')).map(
    (document) => document.toJS(),
  ) as {
    settings?: unknown
    importers: Record<string, Importer>
  }[]
  const lockfile = documents.find((document) => document.settings !== undefined)
  if (!lockfile) throw new Error('pnpm-lock.yaml has no project document')
  const edges: string[] = []
  const offenders: string[] = []
  for (const [importer, groups] of Object.entries(lockfile.importers)) {
    for (const type of ['dependencies', 'devDependencies', 'optionalDependencies']) {
      for (const [name, entry] of Object.entries(groups[type] ?? {})) {
        if (!names.has(name)) continue
        edges.push(`${importer} → ${name}`)
        if (!entry.version.startsWith('link:')) {
          offenders.push(`${importer} → ${name}@${entry.specifier} resolved to ${entry.version}`)
        }
      }
    }
  }
  expect(edges.length).toBeGreaterThan(20)
  expect(offenders).toEqual([])
})

// `@shumoku/renderer` publishes core's build inside its own (`scripts/pack.ts`), not bundled with
// core's dependencies, so it has to declare them. A dependency added to core and not to the
// renderer would install nowhere and break the published package.
test('the renderer declares the dependencies of the core it carries', () => {
  type Pkg = { dependencies?: Record<string, string> }
  const read = (path: string) =>
    JSON.parse(readFileSync(new URL(`${path}/package.json`, root), 'utf8')) as Pkg
  const core = read('libs/@shumoku/core').dependencies ?? {}
  const renderer = read('libs/@shumoku/renderer').dependencies ?? {}
  const missing = Object.entries(core)
    .filter(([name, range]) => renderer[name] !== range)
    .map(([name, range]) => `${name}@${range}`)
  expect(Object.keys(core).length).toBeGreaterThan(0)
  expect(missing).toEqual([])
})

// npm gets the renderer's `pack/` (`publishConfig.directory`), which only `build:publish`
// assembles. Both release workflows build with `build:packages` right before they publish.
test("the packages are built with the renderer's publish directory", () => {
  expect(manifest.scripts['build:packages']).toContain(
    'pnpm --filter @shumoku/renderer run build:publish',
  )
  for (const file of ['release.yml', 'release-beta.yml']) {
    const text = readFileSync(new URL(`../.github/workflows/${file}`, import.meta.url), 'utf8')
    expect(text).toContain('run: pnpm run build:packages')
  }
})
