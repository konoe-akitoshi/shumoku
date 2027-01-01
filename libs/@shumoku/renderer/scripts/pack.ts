// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only
// For commercial licensing, contact: contact@shumoku.dev

/**
 * Assembles what npm receives in `pack/` (`publishConfig.directory`). `@shumoku/core` is not
 * published, so its build goes in as `dist/core/`, and every import of `@shumoku/core` in the
 * renderer's build points there instead. The workspace keeps using `dist/` with core as a package,
 * so the Server and the Editor never hold two copies of core.
 */

import { cpSync, existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, sep } from 'node:path'

const here = join(import.meta.dirname, '..')
const coreDist = join(here, '..', 'core', 'dist')
const out = join(here, 'pack')
const outDist = join(out, 'dist')

/**
 * Source maps point at `src/`, which is not published. Tests, their fixtures and helpers, the dev
 * page and the icon generator script are not published either: no export reaches them.
 */
const unpublished = [
  /\.map$/,
  /\.test\.(js|d\.ts)$/,
  /\.fixture\.json$/,
  /[\\/]dist[\\/]dev\.(js|d\.ts)$/,
  /[\\/]drawing[\\/]([^\\/]+[\\/])?testing($|[\\/]|\.(js|d\.ts)$)/,
  /[\\/]structure[\\/]fixtures\.(js|d\.ts)$/,
  /[\\/]icons[\\/]build-icons\.(js|d\.ts)$/,
]
const published = (path: string) => !unpublished.some((pattern) => pattern.test(path))

rmSync(out, { recursive: true, force: true })
cpSync(join(here, 'dist'), outDist, { recursive: true, filter: published })
cpSync(coreDist, join(outDist, 'core'), { recursive: true, filter: published })

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    return entry.isDirectory() ? files(path) : [path]
  })

/** `@shumoku/core` or `@shumoku/core/<sub>` as a path from `file` to `dist/core/`. */
function corePath(file: string, sub: string | undefined): string {
  const target = join(outDist, 'core', sub ?? '', 'index.js')
  const path = relative(dirname(file), target).split(sep).join('/')
  return path.startsWith('.') ? path : `./${path}`
}

const specifier = /(['"])@shumoku\/core(?:\/([a-z-]+))?\1/g
// The maps are left out, so a comment naming one would make bundlers and debuggers look for it.
const sourceMapComment = /^\/\/# sourceMappingURL=.*$\n?/gm
const rewritten = files(outDist)
  .filter((file) => /\.(js|d\.ts|svelte)$/.test(file))
  .flatMap((file) => {
    const text = readFileSync(file, 'utf8')
    const next = text
      .replace(
        specifier,
        (_: string, quote: string, sub?: string) => `${quote}${corePath(file, sub)}${quote}`,
      )
      .replace(sourceMapComment, '')
    return next === text ? [] : [{ file, next }]
  })
for (const { file, next } of rewritten) writeFileSync(file, next)

const left = files(outDist).filter((file) => new RegExp(specifier).test(readFileSync(file, 'utf8')))
if (left.length > 0) {
  throw new Error(`@shumoku/core is still imported by ${left.map((f) => relative(out, f))}`)
}

/** The workspace's Svelte condition reads `src/`; the published one reads the packaged `dist/`. */
type Conditions = Record<string, string>
function fromDist(conditions: Conditions | string): Conditions | string {
  if (typeof conditions === 'string') return conditions
  return Object.fromEntries(
    Object.entries(conditions).map(([condition, path]) => [
      condition,
      condition === 'svelte' ? path.replace(/^\.\/src\//, './dist/').replace(/\.ts$/, '.js') : path,
    ]),
  )
}

const pkg = JSON.parse(readFileSync(join(here, 'package.json'), 'utf8')) as Record<string, unknown>
const exportsMap = pkg.exports as Record<string, Conditions | string>
const { devDependencies: _dev, scripts: _scripts, publishConfig: _publish, ...rest } = pkg
const manifest = {
  ...rest,
  svelte: './dist/index.js',
  exports: Object.fromEntries(
    Object.entries(exportsMap).map(([path, conditions]) => [path, fromDist(conditions)]),
  ),
  files: ['dist'],
  publishConfig: { access: 'public' },
}
writeFileSync(join(out, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`)

for (const name of ['README.md', 'CHANGELOG.md']) {
  if (existsSync(join(here, name))) cpSync(join(here, name), join(out, name))
}
cpSync(join(here, '..', '..', '..', 'LICENSE'), join(out, 'LICENSE'))

console.log(`pack/: core bundled, ${rewritten.length} files rewritten`)
