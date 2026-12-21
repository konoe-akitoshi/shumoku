import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Result } from '@praha/byethrow'
import * as v from 'valibot'
import { loadPluginsReference } from '../../src/lib/data/references/plugins'
import { loadServerApiReference, OPENAPI_FILE } from '../../src/lib/data/references/server-api'
import {
  documentationSourceCommit,
  loadRepositoryPages,
} from '../../src/lib/data/repository-sources'
import { LocalizedSources, RepositoryDocsModel } from '../../src/lib/domain/repository'
import type { ServerDocsArtifact } from '../../src/lib/domain/server-docs'
import { LocaleSchema } from '../../src/lib/domain/site'
import { DocsNavigationItem } from '../../src/lib/features/navigation/navigation'
import { ProductVersion } from '../../src/lib/features/versioning/server-version'
import { parseWithContext } from '../../src/lib/shared/valibot'

type Channel = 'development' | 'beta' | 'stable'

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url))
const REPOSITORY_ROOT = path.resolve(SCRIPT_DIRECTORY, '../../../..')
const GENERATED_ROOT = path.join(REPOSITORY_ROOT, 'apps/docs/.generated')
const OUTPUT_PATH =
  process.env['SHUMOKU_DOCS_ARTIFACT_OUTPUT'] ?? path.join(GENERATED_ROOT, 'server-artifact.json')

const PackageManifestSchema = v.object({
  version: v.string(),
})

const GeneratedGuideSchema = v.looseObject({
  file: v.string(),
  locale: LocaleSchema,
  slug: v.pipe(v.string(), v.startsWith('server/')),
})

const GuideIndexSchema = v.object({
  guides: v.array(GeneratedGuideSchema),
})

function sha256(value: string | Uint8Array): string {
  return createHash('sha256').update(value).digest('hex')
}

async function readJson<T>(filePath: string, schema: v.GenericSchema<unknown, T>): Promise<T> {
  const value: unknown = JSON.parse(await readFile(filePath, 'utf8'))

  return Result.unwrap(parseWithContext(schema, value, filePath))
}

function withSourceRef<T>(value: T, sourceRef: string): T {
  return JSON.parse(JSON.stringify(value).replaceAll('/blob/main/', `/blob/${sourceRef}/`)) as T
}

function guideBody(contents: string, file: string): string {
  const match = contents.match(/^---\n[\s\S]*?\n---\n([\s\S]*)$/)
  const body = match?.[1]
  if (body === undefined) throw new Error(`${file}: invalid guide frontmatter`)

  return body
}

const packagePath = path.join(REPOSITORY_ROOT, 'apps/server/package.json')
const packageManifest = await readJson(packagePath, PackageManifestSchema)
const productVersion = Result.unwrap(ProductVersion.seal(packageManifest.version))

const releaseMode = process.env['SHUMOKU_DOCS_RELEASE'] === 'true'
const expectedChannel: Channel = productVersion.includes('-beta.') ? 'beta' : 'stable'
const channel: Channel = releaseMode ? expectedChannel : 'development'
const version = releaseMode ? productVersion : 'next'
const tag = releaseMode ? `server-v${productVersion}` : null
const configuredChannel = process.env['SHUMOKU_DOCS_CHANNEL']
const configuredTag = process.env['SHUMOKU_DOCS_TAG']
if (configuredChannel && configuredChannel !== channel) {
  throw new Error(`Server docs channel ${configuredChannel} does not match ${channel}`)
}
if (configuredTag && configuredTag !== tag) {
  throw new Error(`Server docs tag ${configuredTag} does not match ${tag}`)
}

const configuredCommit = documentationSourceCommit()
if (releaseMode && !configuredCommit) {
  throw new Error('Set SHUMOKU_DOCS_COMMIT to the commit a Server release documents')
}
// Without a configured commit, the working-tree artifact links to `main`.
const commit = configuredCommit ?? 'main'
const sourceRef = tag ?? commit
const guideIndexPath = path.join(GENERATED_ROOT, 'server-guide-index.json')
const serverApi = Result.unwrap(await loadServerApiReference(REPOSITORY_ROOT))
const plugins = Result.unwrap(await loadPluginsReference(REPOSITORY_ROOT))
const guideModel = await readJson(guideIndexPath, GuideIndexSchema)

const inputDigests: Record<string, string> = {}
const inputPaths = [
  packagePath,
  path.join(REPOSITORY_ROOT, OPENAPI_FILE),
  ...plugins.plugins.map(({ source }) => path.join(REPOSITORY_ROOT, source.file)),
  guideIndexPath,
]
for (const filePath of inputPaths) {
  inputDigests[path.relative(REPOSITORY_ROOT, filePath)] = sha256(await readFile(filePath))
}

const guides = []
for (const guide of guideModel.guides) {
  const sourcePath = path.join(REPOSITORY_ROOT, guide.file)
  const contents = await readFile(sourcePath, 'utf8')
  inputDigests[guide.file] = sha256(contents)
  guides.push({ ...guide, body: guideBody(contents, guide.file) })
}
guides.sort((left, right) =>
  `${left.locale}/${left.slug}`.localeCompare(`${right.locale}/${right.slug}`),
)

const pages = Result.unwrap(await loadRepositoryPages(REPOSITORY_ROOT))
  .filter(({ owner }) => owner === 'server')
  .sort((left, right) => left.route.localeCompare(right.route))
for (const page of pages) {
  for (const { file } of LocalizedSources.all(page.sources)) {
    inputDigests[file] = sha256(await readFile(path.join(REPOSITORY_ROOT, file)))
  }
}

const content = withSourceRef(
  {
    schemaVersion: 2,
    product: 'server',
    release: {
      version,
      productVersion,
      channel,
      tag,
      sourceCommit: commit,
    },
    references: {
      api: {
        ...serverApi,
        api: { ...serverApi.api, version: productVersion },
      },
      plugins,
    },
    guides,
    pages,
  },
  sourceRef,
)
const snapshot = content as unknown as ServerDocsArtifact
const navigation = Object.fromEntries(
  (['en', 'ja'] as const).map((lang) => {
    const base = `/${lang}/server/${version}`
    const groups = Result.unwrap(
      DocsNavigationItem.forPath(
        base,
        lang,
        RepositoryDocsModel.seal({ sourceCommit: commit, pages: [] }),
        snapshot,
      ),
    )
    const linked = new Set<string>(
      groups.flatMap((item) => DocsNavigationItem.links(item).map(({ href }) => href)),
    )
    const extra = [
      ...snapshot.guides
        .filter((guide) => guide.locale === lang && guide.id !== 'server.overview')
        .map((guide) => ({
          label: guide.title,
          href: `${base}/guides/${guide.slug.replace(/^server\//, '')}`,
        })),
      ...snapshot.pages
        .filter((page) => page.publication === 'public' && page.route !== 'overview')
        .map((page) => ({
          label: page.title[lang] ?? page.title[page.canonicalLocale] ?? page.id,
          href: `${base}/${page.route}`,
        })),
    ].filter(({ href }) => !linked.has(href))
    const serialized = groups.map((item) => DocsNavigationItem.toArtifactItem(item))
    if (extra.length) {
      serialized.push({
        label: lang === 'ja' ? 'その他のドキュメント' : 'More documentation',
        links: extra,
      })
    }
    return [lang, serialized]
  }),
)
const versionedContent = { ...content, navigation }
const integrity = {
  algorithm: 'sha256',
  inputs: Object.fromEntries(
    Object.entries(inputDigests).sort(([left], [right]) => left.localeCompare(right)),
  ),
  contentDigest: sha256(JSON.stringify(versionedContent)),
}

await mkdir(path.dirname(OUTPUT_PATH), { recursive: true })
await writeFile(OUTPUT_PATH, `${JSON.stringify({ ...versionedContent, integrity }, null, 2)}\n`)
console.log(
  `[docs] generated ${path.relative(REPOSITORY_ROOT, OUTPUT_PATH)} (${version}, ${guides.length} localized Server guides)`,
)
