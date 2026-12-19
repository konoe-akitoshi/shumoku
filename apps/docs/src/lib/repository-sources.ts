import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import type {
  RepositoryDocumentAudience,
  RepositoryDocumentKind,
  RepositoryDocumentOwner,
  RepositoryDocumentPublication,
  RepositoryPage,
} from './docs-model'

// Reads the documents the site renders from the repository: the Markdown under `apps/docs/content/`
// (metadata in frontmatter, owner from the first directory) and the files `apps/docs/docs.manifest.json`
// lists, which stay where GitHub and npm show them. Server guides (`*.guide.{en,ja}.md`) are read
// by `normalize-server-guides.ts` instead. Plain TypeScript: the Astro content collection and the
// generation scripts both use it.

type Locale = 'en' | 'ja'

interface DocumentDeclaration {
  id: string
  owner: RepositoryDocumentOwner
  route: string
  locale: Locale
  canonicalLocale?: Locale
  title: string
  description: string
  kind?: RepositoryDocumentKind
  audience?: RepositoryDocumentAudience
  publication?: RepositoryDocumentPublication
  searchable?: boolean
}

const owners: readonly RepositoryDocumentOwner[] = ['project', 'library', 'cli', 'server', 'editor']
const kinds: readonly RepositoryDocumentKind[] = ['overview', 'guide', 'reference', 'policy']
const audiences: readonly RepositoryDocumentAudience[] = ['user', 'developer', 'maintainer']
const publications: readonly RepositoryDocumentPublication[] = ['public', 'unlisted', 'private']

const contentDirectory = 'apps/docs/content'
const manifestFile = 'apps/docs/docs.manifest.json'

function isOneOf<T extends string>(values: readonly T[], value: unknown): value is T {
  return values.includes(value as T)
}

function requiredString(record: Record<string, unknown>, key: string, context: string): string {
  const value = record[key]
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`${context}: ${key} must be a non-empty string`)
  }
  return value
}

function parseDeclaration(record: Record<string, unknown>, context: string): DocumentDeclaration {
  const { locale, canonicalLocale, owner, kind, audience, publication, searchable } = record
  if (!isOneOf(owners, owner)) throw new Error(`${context}: owner is invalid`)
  if (locale !== 'en' && locale !== 'ja') throw new Error(`${context}: locale must be en or ja`)
  if (canonicalLocale !== undefined && canonicalLocale !== 'en' && canonicalLocale !== 'ja') {
    throw new Error(`${context}: canonicalLocale must be en or ja`)
  }
  if (kind !== undefined && !isOneOf(kinds, kind)) throw new Error(`${context}: kind is invalid`)
  if (audience !== undefined && !isOneOf(audiences, audience)) {
    throw new Error(`${context}: audience is invalid`)
  }
  if (publication !== undefined && !isOneOf(publications, publication)) {
    throw new Error(`${context}: publication is invalid`)
  }
  if (searchable !== undefined && typeof searchable !== 'boolean') {
    throw new Error(`${context}: searchable must be boolean`)
  }
  return {
    id: requiredString(record, 'id', context),
    owner,
    route: requiredString(record, 'route', context).replace(/^\/+|\/+$/g, ''),
    locale,
    ...(canonicalLocale === undefined ? {} : { canonicalLocale }),
    title: requiredString(record, 'title', context),
    description: requiredString(record, 'description', context),
    ...(kind === undefined ? {} : { kind }),
    ...(audience === undefined ? {} : { audience }),
    ...(publication === undefined ? {} : { publication }),
    ...(searchable === undefined ? {} : { searchable }),
  }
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
      kind: document.kind ?? (document.route === 'overview' ? 'overview' : 'guide'),
      audience: document.audience ?? 'user',
      publication: document.publication ?? 'public',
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
    if (existing?.sources[document.locale]) {
      throw new Error(`${file}: duplicate ${document.locale} source for ${document.id}`)
    }
    const page: RepositoryPage = existing ?? {
      id: document.id,
      owner: document.owner,
      route: document.route,
      ...metadata,
      title: {},
      description: {},
      sources: {},
    }
    pages.set(document.id, {
      ...page,
      title: { ...page.title, [document.locale]: document.title },
      description: { ...page.description, [document.locale]: document.description },
      sources: { ...page.sources, [document.locale]: { locale: document.locale, file, body } },
    })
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
