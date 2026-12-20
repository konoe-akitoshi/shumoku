import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Result } from '@praha/byethrow'
import {
  documentationSourceCommit,
  loadRepositoryPages,
} from '../../src/lib/data/repository-sources'
import {
  LocalizedSources,
  RepositoryDocsModel,
  type ServerDocsArtifact,
} from '../../src/lib/domain/model'
import { DocsNavigationItem, docsNavigation } from '../../src/lib/features/docs-shell/navigation'

type Channel = 'development' | 'beta' | 'stable'
type JsonRecord = Record<string, unknown>

interface GeneratedGuide extends JsonRecord {
  file: string
  locale: 'en' | 'ja'
  slug: string
}

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url))
const repositoryRoot = path.resolve(scriptDirectory, '../../../..')
const generatedRoot = path.join(repositoryRoot, 'apps/docs/.generated')
const outputPath =
  process.env['SHUMOKU_DOCS_ARTIFACT_OUTPUT'] ?? path.join(generatedRoot, 'server-artifact.json')

function sha256(value: string | Uint8Array): string {
  return createHash('sha256').update(value).digest('hex')
}

async function readJson(filePath: string): Promise<JsonRecord> {
  const value: unknown = JSON.parse(await readFile(filePath, 'utf8'))
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`${filePath} must contain a JSON object`)
  }
  return value as JsonRecord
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

const packagePath = path.join(repositoryRoot, 'apps/server/package.json')
const packageManifest = await readJson(packagePath)
const productVersion = packageManifest['version']
if (typeof productVersion !== 'string' || !/^\d+\.\d+\.\d+(?:-beta\.\d+)?$/.test(productVersion)) {
  throw new Error('apps/server/package.json contains an invalid Server version')
}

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
const referencesRoot = path.join(repositoryRoot, 'apps/docs/references')
const serverPath = path.join(referencesRoot, 'server.json')
const pluginsPath = path.join(referencesRoot, 'plugins.json')
const guideIndexPath = path.join(generatedRoot, 'server-guide-index.json')
const server = await readJson(serverPath)
const plugins = await readJson(pluginsPath)
const guideModel = await readJson(guideIndexPath)
if (!Array.isArray(guideModel['guides'])) {
  throw new Error('server-guide-index.json has no guides array')
}

const inputDigests: Record<string, string> = {}
for (const filePath of [packagePath, serverPath, pluginsPath, guideIndexPath]) {
  inputDigests[path.relative(repositoryRoot, filePath)] = sha256(await readFile(filePath))
}

const guides = []
for (const value of guideModel['guides']) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) continue
  const guide = value as GeneratedGuide
  if (
    typeof guide.file !== 'string' ||
    (guide.locale !== 'en' && guide.locale !== 'ja') ||
    typeof guide.slug !== 'string' ||
    !guide.slug.startsWith('server/')
  ) {
    continue
  }
  const sourcePath = path.join(repositoryRoot, guide.file)
  const contents = await readFile(sourcePath, 'utf8')
  inputDigests[guide.file] = sha256(contents)
  guides.push({ ...guide, body: guideBody(contents, guide.file) })
}
guides.sort((left, right) =>
  `${left.locale}/${left.slug}`.localeCompare(`${right.locale}/${right.slug}`),
)

const loadedPages = await loadRepositoryPages(repositoryRoot)
if (Result.isFailure(loadedPages)) throw loadedPages.error

const pages = loadedPages.value
  .filter(({ owner }) => owner === 'server')
  .sort((left, right) => left.route.localeCompare(right.route))
for (const page of pages) {
  for (const { file } of LocalizedSources.all(page.sources)) {
    inputDigests[file] = sha256(await readFile(path.join(repositoryRoot, file)))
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
        ...server,
        api: {
          ...((server['api'] as JsonRecord | undefined) ?? {}),
          version: productVersion,
        },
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
    const groupsResult = docsNavigation(
      base,
      lang,
      RepositoryDocsModel.seal({ sourceCommit: commit, pages: [] }),
      snapshot,
    )
    if (Result.isFailure(groupsResult)) throw groupsResult.error
    const groups = groupsResult.value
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
    if (extra.length)
      serialized.push({
        label: lang === 'ja' ? 'その他のドキュメント' : 'More documentation',
        links: extra,
      })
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

await mkdir(path.dirname(outputPath), { recursive: true })
await writeFile(outputPath, `${JSON.stringify({ ...versionedContent, integrity }, null, 2)}\n`)
console.log(
  `[docs] generated ${path.relative(repositoryRoot, outputPath)} (${version}, ${guides.length} localized Server guides)`,
)
