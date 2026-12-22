import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { access, readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { Result } from '@praha/byethrow'
import { type NetworkModel, readNetworkModel } from '@shumoku/core'
import { renderNetworkSvg } from '@shumoku/renderer/static'
import * as v from 'valibot'
import { sha256 } from '#lib/data/files.ts'
import { FIXTURE_VERSIONS, VerifiedArtifact } from '#lib/data/server-versions.ts'
import { ServerVersionsModel } from '#lib/domain/server-docs.ts'
import { ProductVersion, ServerVersion } from '#lib/domain/server-version.ts'
import { Lang } from '#lib/domain/site.ts'
import { SearchIndexPath } from '#lib/features/search/search.ts'
import { parseWithContext } from '#lib/shared/valibot.ts'

// Checks the built site in `dist/`. `tsx scripts/check.ts <check>` runs one check:
//
// - (none): generation is deterministic, the getting-started example renders, and every Server
//   version has its pages, search indexes, aliases and redirects (`check`, after a build)
// - site: the shared icons, manifest and per-page identity (every `build`)
// - versions: the version switch and per-version search indexes of a site built with
//   `SHUMOKU_DOCS_SERVER_RELEASES=fixtures` (`check:versions`). SvelteKit's prerenderer enforces
//   internal links during `vite build`

const REPOSITORY_ROOT = path.resolve(import.meta.dirname, '../../..')
const DOCS_ROOT = path.join(REPOSITORY_ROOT, 'apps/docs')
const DOCS_DIST = path.join(DOCS_ROOT, 'dist')
const ASSETS = path.join(REPOSITORY_ROOT, 'assets')
const VERSIONS_FILE = path.join(DOCS_ROOT, '.generated/server-versions.json')

const GENERATED_SOURCES = [
  {
    id: 'server-guide-index',
    source: 'apps/docs/content/server',
    inputs: [],
    generated: 'apps/docs/.generated/server-guide-index.json',
  },
  {
    id: 'server-release-artifact',
    source: 'apps/server/package.json',
    inputs: [
      'apps/server/api/openapi.json',
      'libs/plugins',
      'apps/server/api/src/plugins/manual-plugin.ts',
      'apps/docs/.generated/server-guide-index.json',
      'apps/docs/content/server',
      'apps/docs/docs.manifest.json',
    ],
    generated: 'apps/docs/.generated/server-artifact.json',
  },
  {
    id: 'server-versions',
    source: 'apps/docs/.generated/server-artifact.json',
    inputs: [],
    generated: 'apps/docs/.generated/server-versions.json',
  },
]

const BRAND_ASSETS = [
  'favicon.svg',
  'favicon.ico',
  'favicon-96x96.png',
  'apple-touch-icon.png',
  'web-app-manifest-192x192.png',
  'web-app-manifest-512x512.png',
]

const RawVersionsEnvelopeSchema = v.object({
  versions: v.array(v.unknown()),
})

const MiniSearchIndexSchema = v.object({
  storedFields: v.record(
    v.string(),
    v.looseObject({
      url: v.optional(v.unknown()),
    }),
  ),
})

await main(process.argv[2])

async function main(check: string | undefined) {
  if (check === 'site') return checkSiteIdentity()
  if (check === 'versions') return checkFixtureVersions()
  if (check !== undefined) throw new Error(`Unknown check ${check}; use site or versions`)

  await checkGeneration()
  await checkServerVersions()
}

async function checkGeneration() {
  const missing = await Promise.all(
    GENERATED_SOURCES.flatMap((entry) =>
      [
        ['source', entry.source],
        ['generated', entry.generated],
        ...entry.inputs.map((input) => ['input', input] as const),
      ].map(async ([role, file]) =>
        (await exists(path.join(REPOSITORY_ROOT, file)))
          ? []
          : [`${entry.id}: missing ${role} ${file}`],
      ),
    ),
  )
  const failures = missing.flat()
  if (failures.length > 0) throw new Error(failures.join('\n'))

  const before = await digests()
  const generation = spawnSync('pnpm', ['run', 'generate'], {
    cwd: DOCS_ROOT,
    stdio: 'inherit',
    // pnpm is a .cmd shim on Windows, which only a shell runs.
    shell: process.platform === 'win32',
  })
  if (generation.status !== 0) throw new Error('Second documentation generation failed')
  const after = await digests()
  for (const [index, entry] of GENERATED_SOURCES.entries()) {
    if (before[index] !== after[index]) {
      failures.push(`${entry.id}: generation is not deterministic (${entry.generated})`)
    }
  }

  const examplePath = path.join(REPOSITORY_ROOT, 'libs/@shumoku/core/examples/getting-started.yaml')
  let exampleModel: NetworkModel | undefined
  try {
    exampleModel = readNetworkModel(await readFile(examplePath, 'utf8'))
  } catch (error) {
    failures.push(`getting-started example failed to read: ${String(error)}`)
  }
  if (exampleModel) {
    const svg = renderNetworkSvg(exampleModel)
    if (!svg.includes('<svg') || !svg.includes('data-id="router"')) {
      failures.push('getting-started example did not render the expected SVG')
    }
  }

  const htmlCount = (await htmlFiles()).length
  if (htmlCount === 0) failures.push('No HTML pages were generated in apps/docs/dist')

  if (failures.length > 0) throw new Error(failures.join('\n'))
  console.log(
    `[docs] check passed (${GENERATED_SOURCES.length} sources, ${htmlCount} pages, executable example, deterministic generation)`,
  )
}

async function checkServerVersions() {
  const rawValue: unknown = JSON.parse(await readFile(VERSIONS_FILE, 'utf8'))
  const model = Result.unwrap(ServerVersionsModel.fromRaw(rawValue, VERSIONS_FILE))
  const rawEnvelope = Result.unwrap(
    parseWithContext(RawVersionsEnvelopeSchema, rawValue, VERSIONS_FILE),
  )

  // Verify each raw artifact's contentDigest before Valibot strips unknown legacy keys.
  const artifacts = rawEnvelope.versions.map((artifact, index) =>
    Result.unwrap(VerifiedArtifact.fromRaw(artifact, `server-versions.json versions[${index}]`)),
  )
  const byVersion = new Map(artifacts.map((artifact) => [artifact.release.version, artifact]))

  for (const [alias, expectedChannel] of [
    ['latest', 'stable'],
    ['beta', 'beta'],
    ['next', 'development'],
  ] as const) {
    const version = model.aliases[alias]
    if (version === undefined) continue
    const artifact = byVersion.get(version)
    if (!artifact) throw new Error(`${alias} alias points to missing Server docs ${version}`)
    if (artifact.release.channel !== expectedChannel) {
      throw new Error(
        `${alias} alias points to ${artifact.release.channel}, expected ${expectedChannel}`,
      )
    }
  }

  const defaultIndexes = new Map(
    await Promise.all(
      Lang.all().map(
        async (lang) =>
          [
            lang,
            await indexedUrls(path.join(DOCS_DIST, SearchIndexPath.forScope(lang, undefined))),
          ] as const,
      ),
    ),
  )

  for (const artifact of artifacts) {
    const { version, channel, tag } = artifact.release
    const productVersion = Result.unwrap(ProductVersion.seal(artifact.release.productVersion))
    if (channel === 'development') {
      if (!ServerVersion.isNext(version) || tag !== null) {
        throw new Error('development docs must use next')
      }
    } else if (String(version) !== productVersion || tag !== ProductVersion.tag(productVersion)) {
      throw new Error(`${version}: tag and version do not match`)
    }
    // A release documents one commit. The working-tree artifact links to `main` when no commit is
    // configured (`documentationSourceCommit`).
    if (
      channel !== 'development' &&
      collectStrings(VerifiedArtifact.toRecord(artifact)).some((item) =>
        item.includes('/blob/main/'),
      )
    ) {
      throw new Error(`${version}: source links must use an immutable tag or commit`)
    }
    const inDefaultSearch =
      version === model.aliases.latest || (!model.aliases.latest && version === model.aliases.beta)
    for (const lang of Lang.all()) {
      const landing = path.join(DOCS_DIST, lang, 'server', `${version}.html`)
      if (!(await exists(landing))) throw new Error(`${version}: missing ${lang} Server landing`)
      const markdownPath = path.join(DOCS_DIST, lang, 'server', `${version}.md`)
      if (!(await exists(markdownPath))) {
        throw new Error(`${version}: missing ${lang} Server Markdown mirror`)
      }
      const markdown = await readFile(markdownPath, 'utf8')
      if (!markdown.includes(`Server documentation version: ${version}`)) {
        throw new Error(`${version}: ${lang} Markdown mirror does not name its version`)
      }
      const landingUrl = `/${lang}/server/${version}`
      const versionUrls = await indexedUrls(
        path.join(DOCS_DIST, SearchIndexPath.forScope(lang, version)),
      )
      if (!versionUrls.has(landingUrl)) {
        throw new Error(`${version}: ${lang} version search index is missing ${landingUrl}`)
      }
      const defaultUrls = defaultIndexes.get(lang)
      if (!defaultUrls || defaultUrls.has(landingUrl) !== inDefaultSearch) {
        throw new Error(`${version}: ${lang} page has the wrong default search index membership`)
      }
    }
  }

  const redirects = await readFile(path.join(DOCS_DIST, '_redirects'), 'utf8')
  const defaultServer = model.aliases.latest ?? model.aliases.beta ?? model.aliases.next
  if (defaultServer !== undefined) {
    for (const lang of Lang.all()) {
      const rule = `/${lang}/server /${lang}/server/${defaultServer} 302`
      if (!redirects.includes(rule)) throw new Error(`Server: missing redirect rule "${rule}"`)
    }
  }

  if (model.aliases.beta !== undefined) {
    for (const lang of Lang.all()) {
      const rule = `/${lang}/server/beta /${lang}/server/${model.aliases.beta} 302`
      if (!redirects.includes(rule)) throw new Error(`beta: missing redirect rule "${rule}"`)
    }
  }

  const presentAliases = (['latest', 'beta', 'next'] as const).filter(
    (alias) => model.aliases[alias] !== undefined,
  )
  console.log(
    `[docs] Server versions check passed (${artifacts.length} artifacts; aliases ${presentAliases.join(', ') || 'none'})`,
  )
}

async function checkSiteIdentity() {
  for (const name of BRAND_ASSETS) {
    assert.deepEqual(
      await readFile(path.join(DOCS_DIST, name)),
      await readFile(path.join(ASSETS, name)),
      `${name} must match canonical brand assets`,
    )
  }
  const manifest = JSON.parse(await readFile(path.join(DOCS_DIST, 'site.webmanifest'), 'utf8'))
  assert.equal(manifest.name, 'Shumoku Docs')
  assert.equal(manifest.display, 'browser')
  for (const icon of manifest.icons) await readFile(path.join(DOCS_DIST, icon.src.slice(1)))

  const pages = await htmlFiles()
  for (const file of pages) {
    const html = await readFile(path.join(DOCS_DIST, file), 'utf8')
    assert.ok(html.includes('href="/favicon.svg"'), `${file}: missing favicon`)
    assert.ok(html.includes('href="/apple-touch-icon.png"'), `${file}: missing touch icon`)
    assert.ok(html.includes('href="/site.webmanifest"'), `${file}: missing manifest`)
    if (html.includes('application/ld+json')) {
      assert.equal((html.match(/property="og:title"/g) ?? []).length, 1, `${file}: one OG title`)
      assert.equal((html.match(/rel="canonical"/g) ?? []).length, 1, `${file}: one canonical`)
    }
  }
  assert.ok(pages.length > 0)
  console.log(`Site identity checked: ${pages.length} HTML pages and shared icon assets`)
}

async function checkFixtureVersions() {
  const model = Result.unwrap(
    ServerVersionsModel.fromRaw(JSON.parse(await readFile(VERSIONS_FILE, 'utf8')), VERSIONS_FILE),
  )
  const versions = Result.unwrap(Result.sequence(FIXTURE_VERSIONS, ServerVersion.seal))
  const built = model.versions.map((artifact) => artifact.release.version)
  if (!versions.every((version) => built.includes(version))) {
    throw new Error(
      'The site was not built with the fixture versions. Run `SHUMOKU_DOCS_SERVER_RELEASES=fixtures pnpm run docs:check` first.',
    )
  }

  for (const lang of Lang.all()) {
    for (const version of versions) {
      if (!(await exists(path.join(DOCS_DIST, SearchIndexPath.forScope(lang, version))))) {
        throw new Error(`${version}: missing ${lang} search index`)
      }
    }
  }
  const apiPage = await readFile(path.join(DOCS_DIST, 'ja/server/0.0.1/api.html'), 'utf8')
  if (!apiPage.includes('href="/ja/server/0.0.2/api"')) {
    throw new Error('Version switch lost API page')
  }
  console.log('[docs] Multiple-version build, search indexes, and version switch passed')
}

async function exists(filePath: string): Promise<boolean> {
  return access(filePath).then(
    () => true,
    () => false,
  )
}

/** The digest of each generated file, in the order of `GENERATED_SOURCES`. */
async function digests(): Promise<string[]> {
  return Promise.all(
    GENERATED_SOURCES.map(async ({ generated }) =>
      sha256(await readFile(path.join(REPOSITORY_ROOT, generated))),
    ),
  )
}

/** The HTML files in `dist/`, relative to it. */
async function htmlFiles(): Promise<string[]> {
  return (await readdir(DOCS_DIST, { recursive: true })).filter((file) => file.endsWith('.html'))
}

async function indexedUrls(indexFile: string): Promise<Set<string>> {
  const parsed: unknown = JSON.parse(await readFile(indexFile, 'utf8'))
  const index = Result.unwrap(parseWithContext(MiniSearchIndexSchema, parsed, indexFile))

  return new Set(
    Object.values(index.storedFields)
      .map((entry) => entry.url)
      .filter((url): url is string => typeof url === 'string'),
  )
}

function collectStrings(value: unknown): string[] {
  if (typeof value === 'string') return [value]
  if (Array.isArray(value)) return value.flatMap(collectStrings)
  if (typeof value !== 'object' || value === null) return []

  return Object.values(value as Record<string, unknown>).flatMap(collectStrings)
}
