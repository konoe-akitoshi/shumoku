import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { Result } from '@praha/byethrow'
import { ErrorFactory } from '@praha/error-factory'
import { pipe } from '@shumoku/utils'
import { Val } from 'valof'
import {
  type InvalidRepositoryValueError,
  LocalizedSources,
  LocalizedText,
  RepositoryDocumentAudience,
  RepositoryDocumentKind,
  RepositoryDocumentOwner,
  RepositoryDocumentPublication,
  RepositoryDocumentSource,
  RepositoryPage,
} from '#lib/domain/model.js'
import { Lang } from '#lib/domain/site.js'

// Reads the documents the site renders from the repository: the Markdown under `apps/docs/content/`
// (metadata in frontmatter, owner from the first directory) and the files `apps/docs/docs.manifest.json`
// lists, which stay where GitHub and npm show them. Server guides (`*.guide.{en,ja}.md`) are read
// by `normalize-server-guides.ts` instead. Plain TypeScript: the site's loaders and the generation
// scripts both use it.

const CONTENT_DIRECTORY = 'apps/docs/content'
const MANIFEST_FILE = 'apps/docs/docs.manifest.json'

export class RepositoryFrontmatterError extends ErrorFactory({
  name: 'RepositoryFrontmatterError',
  message: ({ file, details }) => `${file}: ${details}`,
  fields: ErrorFactory.fields<{ file: string; details: string }>(),
}) {}

export class RepositoryDeclarationError extends ErrorFactory({
  name: 'RepositoryDeclarationError',
  message: ({ context, details }) => `${context}: ${details}`,
  fields: ErrorFactory.fields<{ context: string; details: string }>(),
}) {}

export class RepositoryManifestError extends ErrorFactory({
  name: 'RepositoryManifestError',
  message: ({ context, details }) => `${context}: ${details}`,
  fields: ErrorFactory.fields<{ context: string; details: string }>(),
}) {}

export class RepositoryPageConflictError extends ErrorFactory({
  name: 'RepositoryPageConflictError',
  message: ({ file, details }) => `${file}: ${details}`,
  fields: ErrorFactory.fields<{ file: string; details: string }>(),
}) {}

export class RepositoryFileReadError extends ErrorFactory({
  name: 'RepositoryFileReadError',
  message: ({ file }) => `Failed to read repository file: ${file}`,
  fields: ErrorFactory.fields<{ file: string }>(),
}) {}

export type RepositorySourceError =
  | RepositoryFrontmatterError
  | RepositoryDeclarationError
  | RepositoryManifestError
  | RepositoryPageConflictError
  | RepositoryFileReadError
  | InvalidRepositoryValueError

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

/** Every document the site renders, sorted by id, each locale of a page merged into one. */
export async function loadRepositoryPages(
  repositoryRoot: string,
): Result.ResultAsync<RepositoryPage[], RepositorySourceError> {
  const manifestDocs = await readManifestDocuments(repositoryRoot)
  if (Result.isFailure(manifestDocs)) return manifestDocs

  const contentDocs = await readContentDocuments(repositoryRoot)
  if (Result.isFailure(contentDocs)) return contentDocs

  const documents = [...manifestDocs.value, ...contentDocs.value]
  const pages = new Map<string, RepositoryPage>()
  const routes = new Set<string>()
  for (const { declaration: document, file, body } of documents) {
    const routeKey = `${document.owner}/${document.route}`
    const existing = pages.get(document.id)
    if (routes.has(routeKey) && !existing) {
      return Result.fail(
        new RepositoryPageConflictError({ file, details: `duplicate route ${routeKey}` }),
      )
    }
    if (existing && (existing.owner !== document.owner || existing.route !== document.route)) {
      return Result.fail(
        new RepositoryPageConflictError({
          file,
          details: `localized page ${document.id} must keep owner and route`,
        }),
      )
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
      return Result.fail(
        new RepositoryPageConflictError({
          file,
          details: `localized page ${document.id} has inconsistent metadata`,
        }),
      )
    }

    const locale: 'en' | 'ja' = document.locale
    if (existing?.sources[locale]) {
      return Result.fail(
        new RepositoryPageConflictError({
          file,
          details: `duplicate ${locale} source for ${document.id}`,
        }),
      )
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

  return Result.succeed([...pages.values()].sort((left, right) => left.id.localeCompare(right.id)))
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

function requiredString(
  record: Record<string, unknown>,
  key: string,
  context: string,
): Result.Result<string, RepositoryDeclarationError> {
  const value = record[key]
  if (typeof value !== 'string' || value.trim() === '') {
    return Result.fail(
      new RepositoryDeclarationError({ context, details: `${key} must be a non-empty string` }),
    )
  }

  return Result.succeed(value)
}

function parseDeclaration(
  record: Record<string, unknown>,
  context: string,
): Result.Result<DocumentDeclaration, RepositoryDeclarationError | InvalidRepositoryValueError> {
  const { locale, canonicalLocale, owner, kind, audience, publication, searchable } = record
  if (locale !== 'en' && locale !== 'ja') {
    return Result.fail(
      new RepositoryDeclarationError({ context, details: 'locale must be en or ja' }),
    )
  }
  if (canonicalLocale !== undefined && canonicalLocale !== 'en' && canonicalLocale !== 'ja') {
    return Result.fail(
      new RepositoryDeclarationError({ context, details: 'canonicalLocale must be en or ja' }),
    )
  }
  if (searchable !== undefined && typeof searchable !== 'boolean') {
    return Result.fail(
      new RepositoryDeclarationError({ context, details: 'searchable must be boolean' }),
    )
  }

  const id = requiredString(record, 'id', context)
  if (Result.isFailure(id)) return id

  const parsedOwner = RepositoryDocumentOwner.fromRaw(owner, `${context}: owner`)
  if (Result.isFailure(parsedOwner)) return parsedOwner

  const route = requiredString(record, 'route', context)
  if (Result.isFailure(route)) return route

  const title = requiredString(record, 'title', context)
  if (Result.isFailure(title)) return title

  const description = requiredString(record, 'description', context)
  if (Result.isFailure(description)) return description

  const parsedKind =
    kind === undefined
      ? Result.succeed(undefined)
      : RepositoryDocumentKind.fromRaw(kind, `${context}: kind`)
  if (Result.isFailure(parsedKind)) return parsedKind

  const parsedAudience =
    audience === undefined
      ? Result.succeed(undefined)
      : RepositoryDocumentAudience.fromRaw(audience, `${context}: audience`)
  if (Result.isFailure(parsedAudience)) return parsedAudience

  const parsedPublication =
    publication === undefined
      ? Result.succeed(undefined)
      : RepositoryDocumentPublication.fromRaw(publication, `${context}: publication`)
  if (Result.isFailure(parsedPublication)) return parsedPublication

  return Result.succeed(
    DocumentDeclaration.seal({
      id: DocumentId.seal(id.value),
      owner: parsedOwner.value,
      route: DocumentRoute.seal(route.value.replace(/^\/+|\/+$/g, '')),
      locale: Lang.seal(locale),
      canonicalLocale: canonicalLocale === undefined ? undefined : Lang.seal(canonicalLocale),
      title: RepositoryDocumentTitle.seal(title.value),
      description: DocumentSummary.seal(description.value),
      kind: parsedKind.value,
      audience: parsedAudience.value,
      publication: parsedPublication.value,
      searchable: searchable === undefined ? undefined : DocumentSearchable.seal(searchable),
    }),
  )
}

/** Splits `key: value` frontmatter from the body. `true` and `false` become booleans. */
function splitFrontmatter(
  contents: string,
  file: string,
): Result.Result<{ metadata: Record<string, unknown>; body: string }, RepositoryFrontmatterError> {
  const match = contents.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/)
  const frontmatter = match?.[1]
  const body = match?.[2]
  if (frontmatter === undefined || body === undefined) {
    return Result.fail(
      new RepositoryFrontmatterError({
        file,
        details: 'document must start with YAML frontmatter',
      }),
    )
  }

  const entries: Array<readonly [string, string | boolean]> = []
  for (const line of frontmatter.split('\n')) {
    const field = line.match(/^([A-Za-z][A-Za-z0-9]*):\s*(.*)$/)
    const key = field?.[1]
    const value = field?.[2]
    if (!key || value === undefined) {
      return Result.fail(
        new RepositoryFrontmatterError({ file, details: `unsupported frontmatter line: ${line}` }),
      )
    }
    entries.push([key, value === 'true' ? true : value === 'false' ? false : value])
  }

  return Result.succeed({ metadata: Object.fromEntries(entries), body })
}

async function collectMarkdown(
  directory: string,
): Result.ResultAsync<string[], RepositoryFileReadError> {
  const entries = await Result.try({
    try: () => readdir(directory, { withFileTypes: true }),
    catch: (cause) => new RepositoryFileReadError({ file: directory, cause }),
  })
  if (Result.isFailure(entries)) return entries

  const nested = await Promise.all(
    entries.value.map(async (entry) => {
      const entryPath = path.join(directory, entry.name)
      if (entry.isDirectory()) return collectMarkdown(entryPath)
      const isDocument =
        entry.isFile() && entry.name.endsWith('.md') && !/\.guide\.(en|ja)\.md$/.test(entry.name)
      return Result.succeed(isDocument ? [entryPath] : [])
    }),
  )

  return pipe(
    Result.sequence(nested),
    Result.map((lists) => lists.flat()),
  )
}

async function readContentDocuments(
  repositoryRoot: string,
): Result.ResultAsync<
  Array<{ declaration: DocumentDeclaration; file: string; body: string }>,
  | RepositoryFileReadError
  | RepositoryFrontmatterError
  | RepositoryDeclarationError
  | InvalidRepositoryValueError
> {
  const files = await collectMarkdown(path.join(repositoryRoot, CONTENT_DIRECTORY))
  if (Result.isFailure(files)) return files

  const results = await Promise.all(
    files.value.sort().map(async (filePath) => {
      const file = path.relative(repositoryRoot, filePath).split(path.sep).join('/')
      const raw = await Result.try({
        try: () => readFile(filePath, 'utf8'),
        catch: (cause) => new RepositoryFileReadError({ file, cause }),
      })
      if (Result.isFailure(raw)) return raw

      const split = splitFrontmatter(raw.value, file)
      if (Result.isFailure(split)) return split
      const { metadata, body } = split.value

      const owner = file.slice(CONTENT_DIRECTORY.length + 1).split('/')[0]
      const declaration = parseDeclaration({ ...metadata, owner }, file)
      if (Result.isFailure(declaration)) return declaration

      return Result.succeed({ declaration: declaration.value, file, body })
    }),
  )

  return Result.sequence(results)
}

async function readManifestDocuments(
  repositoryRoot: string,
): Result.ResultAsync<
  Array<{ declaration: DocumentDeclaration; file: string; body: string }>,
  | RepositoryFileReadError
  | RepositoryManifestError
  | RepositoryDeclarationError
  | InvalidRepositoryValueError
> {
  const manifestText = await Result.try({
    try: () => readFile(path.join(repositoryRoot, MANIFEST_FILE), 'utf8'),
    catch: (cause) => new RepositoryFileReadError({ file: MANIFEST_FILE, cause }),
  })
  if (Result.isFailure(manifestText)) return manifestText

  const manifest = Result.try({
    try: () => JSON.parse(manifestText.value) as unknown,
    catch: (cause) =>
      new RepositoryManifestError({ context: MANIFEST_FILE, details: 'invalid JSON', cause }),
  })
  if (Result.isFailure(manifest)) return manifest

  if (
    typeof manifest.value !== 'object' ||
    manifest.value === null ||
    Array.isArray(manifest.value)
  ) {
    return Result.fail(
      new RepositoryManifestError({
        context: MANIFEST_FILE,
        details: 'manifest must be an object',
      }),
    )
  }

  const { schemaVersion, documents } = manifest.value as Record<string, unknown>
  if (schemaVersion !== 2 || !Array.isArray(documents)) {
    return Result.fail(
      new RepositoryManifestError({
        context: MANIFEST_FILE,
        details: 'unsupported manifest schema',
      }),
    )
  }

  const results = await Promise.all(
    documents.map(async (value: unknown, index) => {
      const context = `${MANIFEST_FILE}: documents[${index}]`
      if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        return Result.fail(new RepositoryManifestError({ context, details: 'must be an object' }))
      }

      const record = value as Record<string, unknown>
      const rawSource = requiredString(record, 'source', context)
      if (Result.isFailure(rawSource)) return rawSource

      const file = path.posix.normalize(rawSource.value)
      if (file.startsWith('..') || path.posix.isAbsolute(file)) {
        return Result.fail(
          new RepositoryManifestError({
            context,
            details: `source escapes the repository: ${file}`,
          }),
        )
      }

      const body = await Result.try({
        try: () => readFile(path.join(repositoryRoot, file), 'utf8'),
        catch: (cause) => new RepositoryFileReadError({ file, cause }),
      })
      if (Result.isFailure(body)) return body

      const declaration = parseDeclaration(record, context)
      if (Result.isFailure(declaration)) return declaration

      return Result.succeed({ declaration: declaration.value, file, body: body.value })
    }),
  )

  return Result.sequence(results)
}
