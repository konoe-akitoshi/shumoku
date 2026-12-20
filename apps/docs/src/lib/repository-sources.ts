import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { Val } from 'valof'
import {
  LocalizedSources,
  LocalizedText,
  RepositoryDocumentAudience,
  RepositoryDocumentKind,
  RepositoryDocumentOwner,
  RepositoryDocumentPublication,
  RepositoryDocumentSource,
  RepositoryPage,
} from './docs-model'
import { Lang } from './site'

// Reads the documents the site renders from the repository: the Markdown under `apps/docs/content/`
// (metadata in frontmatter, owner from the first directory) and the files `apps/docs/docs.manifest.json`
// lists, which stay where GitHub and npm show them. Server guides (`*.guide.{en,ja}.md`) are read
// by `normalize-server-guides.ts` instead. Plain TypeScript: the site's loaders and the generation
// scripts both use it.

type DocumentId = Val<'DocumentId', string>
const DocumentId = Val.companion<DocumentId>().build()

type DocumentRoute = Val<'DocumentRoute', string>
const DocumentRoute = Val.companion<DocumentRoute>().build()

type RepositoryDocumentTitle = Val<'RepositoryDocumentTitle', string>
const RepositoryDocumentTitle = Val.companion<RepositoryDocumentTitle>().build()

type DocumentSummary = Val<'DocumentSummary', string>
const DocumentSummary = Val.companion<DocumentSummary>().build()

type DocumentSearchable = Val<'DocumentSearchable', boolean>
const DocumentSearchable = Val.companion<DocumentSearchable>().build()

type DocumentDeclaration = Val<
  'DocumentDeclaration',
  {
    id: DocumentId
    owner: RepositoryDocumentOwner
    route: DocumentRoute
    locale: Lang
    canonicalLocale: Lang | undefined
    title: RepositoryDocumentTitle
    description: DocumentSummary
    kind: RepositoryDocumentKind | undefined
    audience: RepositoryDocumentAudience | undefined
    publication: RepositoryDocumentPublication | undefined
    searchable: DocumentSearchable | undefined
  }
>
const DocumentDeclaration = Val.companion<DocumentDeclaration>().build()

const contentDirectory = 'apps/docs/content'
const manifestFile = 'apps/docs/docs.manifest.json'

function requiredString(record: Record<string, unknown>, key: string, context: string): string {
  const value = record[key]
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`${context}: ${key} must be a non-empty string`)
  }
  return value
}

function parseDeclaration(record: Record<string, unknown>, context: string): DocumentDeclaration {
  const { locale, canonicalLocale, owner, kind, audience, publication, searchable } = record
  if (locale !== 'en' && locale !== 'ja') throw new Error(`${context}: locale must be en or ja`)
  if (canonicalLocale !== undefined && canonicalLocale !== 'en' && canonicalLocale !== 'ja') {
    throw new Error(`${context}: canonicalLocale must be en or ja`)
  }
  if (searchable !== undefined && typeof searchable !== 'boolean') {
    throw new Error(`${context}: searchable must be boolean`)
  }
  return DocumentDeclaration.seal({
    id: DocumentId.seal(requiredString(record, 'id', context)),
    owner: RepositoryDocumentOwner.fromRaw(owner, `${context}: owner`),
    route: DocumentRoute.seal(requiredString(record, 'route', context).replace(/^\/+|\/+$/g, '')),
    locale: Lang.seal(locale),
    canonicalLocale: canonicalLocale === undefined ? undefined : Lang.seal(canonicalLocale),
    title: RepositoryDocumentTitle.seal(requiredString(record, 'title', context)),
    description: DocumentSummary.seal(requiredString(record, 'description', context)),
    kind: kind === undefined ? undefined : RepositoryDocumentKind.fromRaw(kind, `${context}: kind`),
    audience:
      audience === undefined
        ? undefined
        : RepositoryDocumentAudience.fromRaw(audience, `${context}: audience`),
    publication:
      publication === undefined
        ? undefined
        : RepositoryDocumentPublication.fromRaw(publication, `${context}: publication`),
    searchable: searchable === undefined ? undefined : DocumentSearchable.seal(searchable),
  })
}

/** Splits `key: value` frontmatter from the body. `true` and `false` become booleans. */
function splitFrontmatter(
  contents: string,
  file: string,
): { metadata: Record<string, unknown>; body: string } {
  const match = contents.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/)
  const frontmatter = match?.[1]
  const body = match?.[2]
  if (frontmatter === undefined || body === undefined) {
    throw new Error(`${file}: document must start with YAML frontmatter`)
  }
  const entries = frontmatter.split('\n').map((line) => {
    const field = line.match(/^([A-Za-z][A-Za-z0-9]*):\s*(.*)$/)
    const key = field?.[1]
    const value = field?.[2]
    if (!key || value === undefined) {
      throw new Error(`${file}: unsupported frontmatter line: ${line}`)
    }
    return [key, value === 'true' ? true : value === 'false' ? false : value] as const
  })
  return { metadata: Object.fromEntries(entries), body }
}

async function collectMarkdown(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true })
  const nested = await Promise.all(
    entries.map(async (entry) => {
      const entryPath = path.join(directory, entry.name)
      if (entry.isDirectory()) return collectMarkdown(entryPath)
      const isDocument =
        entry.isFile() && entry.name.endsWith('.md') && !/\.guide\.(en|ja)\.md$/.test(entry.name)
      return isDocument ? [entryPath] : []
    }),
  )
  return nested.flat()
}

async function readContentDocuments(
  repositoryRoot: string,
): Promise<Array<{ declaration: DocumentDeclaration; file: string; body: string }>> {
  const files = await collectMarkdown(path.join(repositoryRoot, contentDirectory))
  return Promise.all(
    files.sort().map(async (filePath) => {
      const file = path.relative(repositoryRoot, filePath).split(path.sep).join('/')
      const { metadata, body } = splitFrontmatter(await readFile(filePath, 'utf8'), file)
      const owner = file.slice(contentDirectory.length + 1).split('/')[0]
      return { declaration: parseDeclaration({ ...metadata, owner }, file), file, body }
    }),
  )
}

async function readManifestDocuments(
  repositoryRoot: string,
): Promise<Array<{ declaration: DocumentDeclaration; file: string; body: string }>> {
  const manifest: unknown = JSON.parse(
    await readFile(path.join(repositoryRoot, manifestFile), 'utf8'),
  )
  if (typeof manifest !== 'object' || manifest === null || Array.isArray(manifest)) {
    throw new Error(`${manifestFile}: manifest must be an object`)
  }
  const { schemaVersion, documents } = manifest as Record<string, unknown>
  if (schemaVersion !== 2 || !Array.isArray(documents)) {
    throw new Error(`${manifestFile}: unsupported manifest schema`)
  }
  return Promise.all(
    documents.map(async (value: unknown, index) => {
      const context = `${manifestFile}: documents[${index}]`
      if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        throw new Error(`${context} must be an object`)
      }
      const record = value as Record<string, unknown>
      const file = path.posix.normalize(requiredString(record, 'source', context))
      if (file.startsWith('..') || path.posix.isAbsolute(file)) {
        throw new Error(`${context}: source escapes the repository: ${file}`)
      }
      const body = await readFile(path.join(repositoryRoot, file), 'utf8')
      return { declaration: parseDeclaration(record, context), file, body }
    }),
  )
}

/** Every document the site renders, sorted by id, each locale of a page merged into one. */
export async function loadRepositoryPages(repositoryRoot: string): Promise<RepositoryPage[]> {
  const documents = [
    ...(await readManifestDocuments(repositoryRoot)),
    ...(await readContentDocuments(repositoryRoot)),
  ]
  const pages = new Map<string, RepositoryPage>()
  const routes = new Set<string>()
  for (const { declaration: document, file, body } of documents) {
    const routeKey = `${document.owner}/${document.route}`
    const existing = pages.get(document.id)
    if (routes.has(routeKey) && !existing) throw new Error(`${file}: duplicate route ${routeKey}`)
    if (existing && (existing.owner !== document.owner || existing.route !== document.route)) {
      throw new Error(`${file}: localized page ${document.id} must keep owner and route`)
    }
    const metadata = {
      kind:
        document.kind ??
        RepositoryDocumentKind.seal(document.route === 'overview' ? 'overview' : 'guide'),
      audience: document.audience ?? RepositoryDocumentAudience.seal('user'),
      publication: document.publication ?? RepositoryDocumentPublication.seal('public'),
      searchable: document.searchable ?? document.publication !== 'private',
      canonicalLocale: document.canonicalLocale ?? document.locale,
    } as const
    if (
      existing &&
      (existing.kind !== metadata.kind ||
        existing.audience !== metadata.audience ||
        existing.publication !== metadata.publication ||
        existing.searchable !== metadata.searchable ||
        existing.canonicalLocale !== metadata.canonicalLocale)
    ) {
      throw new Error(`${file}: localized page ${document.id} has inconsistent metadata`)
    }
    const locale: 'en' | 'ja' = document.locale
    if (existing?.sources[locale]) {
      throw new Error(`${file}: duplicate ${locale} source for ${document.id}`)
    }
    const page: RepositoryPage =
      existing ??
      RepositoryPage.seal({
        id: document.id,
        owner: document.owner,
        route: document.route,
        ...metadata,
        title: LocalizedText.seal({ en: undefined, ja: undefined }),
        description: LocalizedText.seal({ en: undefined, ja: undefined }),
        sources: LocalizedSources.seal({ en: undefined, ja: undefined }),
      })
    pages.set(
      document.id,
      RepositoryPage.patch(page, (draft) => {
        draft.title = LocalizedText.patch(draft.title, (t) => {
          t[locale] = document.title
        })
        draft.description = LocalizedText.patch(draft.description, (d) => {
          d[locale] = document.description
        })
        draft.sources = LocalizedSources.patch(draft.sources, (s) => {
          s[locale] = RepositoryDocumentSource.seal({ locale, file, body })
        })
      }),
    )
    routes.add(routeKey)
  }
  return [...pages.values()].sort((left, right) => left.id.localeCompare(right.id))
}

/**
 * The commit the documents link to on GitHub: `SHUMOKU_DOCS_COMMIT`, else the commit Cloudflare
 * Pages builds (`CF_PAGES_COMMIT_SHA`), else `main`. It is not read from git, so a build whose
 * inputs did not change stays a cache hit across commits; `vite.config.ts` puts both variables in
 * the cache key.
 */
export function documentationSourceCommit(): string | undefined {
  const configured =
    process.env['SHUMOKU_DOCS_COMMIT']?.trim() || process.env['CF_PAGES_COMMIT_SHA']?.trim()
  return configured || undefined
}
