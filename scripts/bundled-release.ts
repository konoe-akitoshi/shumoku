// A published package that names workspace packages in `devDependencies` carries them in what it
// publishes (`@shumoku/renderer` carries core, `@shumoku/cli` carries core and the renderers). A
// private package has no changeset of its own, so a change to one reaches npm only through a
// changeset that releases each package carrying it. `changeset status` does not see this: it
// skips private packages. Run in CI with the base ref:
//
//   tsx scripts/bundled-release.ts origin/main

import { execFileSync } from 'node:child_process'
import { globSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parse as parseYaml } from 'yaml'

export interface WorkspacePackage {
  name: string
  /** Directory relative to the repository root, without a trailing slash. */
  dir: string
  private: boolean
  dependencies: string[]
  devDependencies: string[]
}

/** The package names a changeset releases; empty for an empty changeset. */
export function changesetReleases(text: string): string[] {
  const front = text.split('---')[1] ?? ''
  return front
    .split('\n')
    .map((line) =>
      line
        .split(':')[0]
        ?.trim()
        .replace(/^['"]|['"]$/g, ''),
    )
    .filter((name): name is string => Boolean(name))
}

/** A changed file that does not change what a package publishes. */
const ignored = (file: string) =>
  /\.(test|spec)\.[cm]?[jt]s$|\.md$|(^|\/)(tests?|__tests__)\//.test(file)

/**
 * Each published package that carries a private package changed by `changedFiles`, and is
 * released by none of `changesets` (those the change adds or edits). An empty changeset among them says no release is needed.
 */
export function unreleasedBundles(
  packages: WorkspacePackage[],
  changedFiles: string[],
  changesets: string[][],
): string[] {
  const byName = new Map(packages.map((pkg) => [pkg.name, pkg]))
  if (changesets.some((releases) => releases.length === 0)) return []
  const released = new Set(changesets.flat())
  const changed = new Set(
    packages
      .filter((pkg) => pkg.private)
      .filter((pkg) =>
        changedFiles.some((file) => file.startsWith(`${pkg.dir}/`) && !ignored(file)),
      )
      .map((pkg) => pkg.name),
  )
  // What a bundle carries: its workspace devDependencies, their dependencies, and what a published
  // package among them carries in turn (the CLI carries the renderer, which carries core).
  const held = (bundle: WorkspacePackage): Set<string> => {
    const seen = new Set<string>()
    const visit = (name: string) => {
      const pkg = byName.get(name)
      if (!pkg || seen.has(name)) return
      seen.add(name)
      for (const dep of pkg.dependencies) visit(dep)
      if (!pkg.private) for (const dep of pkg.devDependencies) visit(dep)
    }
    for (const dep of bundle.devDependencies) visit(dep)
    return seen
  }
  return packages
    .filter((pkg) => !pkg.private && pkg.devDependencies.some((name) => byName.has(name)))
    .filter((bundle) => !released.has(bundle.name))
    .flatMap((bundle) => {
      const moved = [...held(bundle)].filter((name) => changed.has(name))
      return moved.length > 0 ? [`${bundle.name} carries ${moved.join(', ')}`] : []
    })
}

function workspacePackages(root: string): WorkspacePackage[] {
  const patterns = (
    parseYaml(readFileSync(`${root}/pnpm-workspace.yaml`, 'utf8')) as { packages: string[] }
  ).packages
  const excluded = patterns
    .filter((pattern) => pattern.startsWith('!'))
    .map((pattern) => `${pattern.slice(1)}/package.json`)
  const manifests = patterns
    .filter((pattern) => !pattern.startsWith('!'))
    .flatMap((pattern) => globSync(`${pattern}/package.json`, { cwd: root, exclude: excluded }))
  const raw = manifests.map((file) => ({
    file,
    pkg: JSON.parse(readFileSync(`${root}/${file}`, 'utf8')) as {
      name: string
      private?: boolean
      dependencies?: Record<string, string>
      devDependencies?: Record<string, string>
    },
  }))
  const names = new Set(raw.map(({ pkg }) => pkg.name))
  const workspace = (deps: Record<string, string> | undefined) =>
    Object.keys(deps ?? {}).filter((name) => names.has(name))
  return raw.map(({ file, pkg }) => ({
    name: pkg.name,
    dir: file.replace(/\/package\.json$/, ''),
    private: pkg.private === true,
    dependencies: workspace(pkg.dependencies),
    devDependencies: workspace(pkg.devDependencies),
  }))
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const base = process.argv[2]
  if (!base) throw new Error('usage: tsx scripts/bundled-release.ts <base-ref>')
  const root = fileURLToPath(new URL('../', import.meta.url))
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean)
  // Without renames, a file moved out of a package counts for the package it left too.
  const changedFiles = git('diff', '--name-only', '--no-renames', `${base}...HEAD`)
  // A changeset the PR edits counts like one it adds: a name written into it releases the package.
  const touched = git(
    'diff',
    '--name-only',
    '--diff-filter=AM',
    `${base}...HEAD`,
    '--',
    '.changeset',
  )
    .filter((file) => file.endsWith('.md') && !file.endsWith('README.md'))
    .map((file) => changesetReleases(readFileSync(`${root}/${file}`, 'utf8')))
  const offenders = unreleasedBundles(workspacePackages(root), changedFiles, touched)
  if (offenders.length > 0) {
    console.error(
      [
        'A private package changed, and no changeset releases the published package carrying it:',
        ...offenders.map((line) => `  - ${line}`),
        'Add a changeset that names each of them, or `pnpm exec changeset add --empty` if the',
        'change does not need a release.',
      ].join('\n'),
    )
    process.exit(1)
  }
  console.log('Every published package carrying a changed private package is released.')
}
