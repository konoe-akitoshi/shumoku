import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { Result } from '@praha/byethrow'
import { ErrorFactory } from '@praha/error-factory'
import { flow, pipe } from '@shumoku/utils'
import * as v from 'valibot'
import { Val } from 'valof'
import {
  localeSchema,
  LocalizedSources,
  LocalizedText,
  type ModelParseError,
  parseModel,
  RepositoryDocsModel,
  RepositoryDocumentAudience,
  repositoryDocumentAudienceSchema,
  RepositoryDocumentKind,
  repositoryDocumentKindSchema,
  type RepositoryDocumentOwner,
  repositoryDocumentOwnerSchema,
  RepositoryDocumentPublication,
  repositoryDocumentPublicationSchema,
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

export class EmptyDocumentFieldError extends ErrorFactory({
  name: 'EmptyDocumentFieldError',
  message: ({ context, field }) =>
    context
      ? `${context}: ${field} must be a non-empty string`
      : `${field} must be a non-empty string`,
  fields: ErrorFactory.fields<{ field: string; context?: string }>(),
}) {}

export class RepositoryFrontmatterError extends ErrorFactory({
  name: 'RepositoryFrontmatterError',
  message: ({ file, details }) => `${file}: ${details}`,
  fields: ErrorFactory.fields<{ file: string; details: string }>(),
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
  | ModelParseError
  | EmptyDocumentFieldError
  | RepositoryFrontmatterError
  | RepositoryManifestError
  | RepositoryPageConflictError
  | RepositoryFileReadError

type DocumentId = Val<'DocumentId', string>
const DocumentId = Val.companion<DocumentId>()
  .implSeal((value, seal): Result.Result<DocumentId, EmptyDocumentFieldError> => {
    if (value.trim() === '') return Result.fail(new EmptyDocumentFieldError({ field: 'id' }))

    return Result.succeed(seal(value))
  })
  .build()

type DocumentRoute = Val<'DocumentRoute', string>
const DocumentRoute = Val.companion<DocumentRoute>()
  .implSeal((value, seal): Result.Result<DocumentRoute, EmptyDocumentFieldError> => {
    const normalized = value.replace(/^\/+|\/+$/g, '')
    if (normalized.trim() === '') {
      return Result.fail(new EmptyDocumentFieldError({ field: 'route' }))
    }

    return Result.succeed(seal(normalized))
  })
  .build()

type RepositoryDocumentTitle = Val<'RepositoryDocumentTitle', string>
const RepositoryDocumentTitle = Val.companion<RepositoryDocumentTitle>()
  .implSeal((value, seal): Result.Result<RepositoryDocumentTitle, EmptyDocumentFieldError> => {
    if (value.trim() === '') return Result.fail(new EmptyDocumentFieldError({ field: 'title' }))

    return Result.succeed(seal(value))
  })
  .build()

type DocumentSummary = Val<'DocumentSummary', string>
const DocumentSummary = Val.companion<DocumentSummary>()
  .implSeal((value, seal): Result.Result<DocumentSummary, EmptyDocumentFieldError> => {
    if (value.trim() === '') {
      return Result.fail(new EmptyDocumentFieldError({ field: 'description' }))
    }

    return Result.succeed(seal(value))
  })
  .build()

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

const DECLARATION_SCHEMA = v.object({
  id: v.string(),
  owner: repositoryDocumentOwnerSchema,
  route: v.string(),
  locale: localeSchema,
  canonicalLocale: v.optional(localeSchema),
  title: v.string(),
  description: v.string(),
  kind: v.optional(repositoryDocumentKindSchema),
  audience: v.optional(repositoryDocumentAudienceSchema),
  publication: v.optional(repositoryDocumentPublicationSchema),
  searchable: v.optional(v.boolean()),
})

const MANIFEST_DOCUMENT_SCHEMA = v.object({
  ...DECLARATION_SCHEMA.entries,
  source: v.pipe(
    v.string(),
    v.check((value) => value.trim() !== '', 'source must be a non-empty string'),
  ),
})

const MANIFEST_SCHEMA = v.object({
  schemaVersion: v.literal(2),
  documents: v.array(MANIFEST_DOCUMENT_SCHEMA),
})

/** The repository's documents, with the commit they link to. */
export function loadRepositoryDocs(
  repositoryRoot: string,
): Result.ResultAsync<RepositoryDocsModel, RepositorySourceError> {
  return flow(
    loadRepositoryPages(repositoryRoot),
    Result.map((pages) =>
      RepositoryDocsModel.seal({ sourceCommit: documentationSourceCommit() ?? 'main', pages }),
    ),
  )
}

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

function sealDeclaration(
  raw: v.InferOutput<typeof DECLARATION_SCHEMA>,
  context: string,
): Result.Result<DocumentDeclaration, EmptyDocumentFieldError> {
  const withContext = (error: EmptyDocumentFieldError) =>
    new EmptyDocumentFieldError({ field: error.field, context })

  const id = pipe(DocumentId.seal(raw.id), Result.mapError(withContext))
  if (Result.isFailure(id)) return id

  const route = pipe(DocumentRoute.seal(raw.route), Result.mapError(withContext))
  if (Result.isFailure(route)) return route

  const title = pipe(RepositoryDocumentTitle.seal(raw.title), Result.mapError(withContext))
  if (Result.isFailure(title)) return title

  const description = pipe(DocumentSummary.seal(raw.description), Result.mapError(withContext))
  if (Result.isFailure(description)) return description

  return Result.succeed(
    DocumentDeclaration.seal({
      id: id.value,
      owner: raw.owner,
      route: route.value,
      locale: Lang.seal(raw.locale),
      canonicalLocale:
        raw.canonicalLocale === undefined ? undefined : Lang.seal(raw.canonicalLocale),
      title: title.value,
      description: description.value,
      kind: raw.kind,
      audience: raw.audience,
      publication: raw.publication,
      searchable:
        raw.searchable === undefined ? undefined : DocumentSearchable.seal(raw.searchable),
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
  RepositoryFileReadError | RepositoryFrontmatterError | ModelParseError | EmptyDocumentFieldError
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
      const parsed = parseModel(DECLARATION_SCHEMA, { ...metadata, owner }, file)
      if (Result.isFailure(parsed)) return parsed

      const declaration = sealDeclaration(parsed.value, file)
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
  RepositoryFileReadError | RepositoryManifestError | ModelParseError | EmptyDocumentFieldError
> {
  const manifestText = await Result.try({
    try: () => readFile(path.join(repositoryRoot, MANIFEST_FILE), 'utf8'),
    catch: (cause) => new RepositoryFileReadError({ file: MANIFEST_FILE, cause }),
  })
  if (Result.isFailure(manifestText)) return manifestText

  const manifestJson = Result.try({
    try: () => JSON.parse(manifestText.value) as unknown,
    catch: (cause) =>
      new RepositoryManifestError({ context: MANIFEST_FILE, details: 'invalid JSON', cause }),
  })
  if (Result.isFailure(manifestJson)) return manifestJson

  const manifest = parseModel(MANIFEST_SCHEMA, manifestJson.value, MANIFEST_FILE)
  if (Result.isFailure(manifest)) return manifest

  const results = await Promise.all(
    manifest.value.documents.map(async (entry, index) => {
      const context = `${MANIFEST_FILE}: documents[${index}]`
      const file = path.posix.normalize(entry.source)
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

      const declaration = sealDeclaration(entry, context)
      if (Result.isFailure(declaration)) return declaration

      return Result.succeed({ declaration: declaration.value, file, body: body.value })
    }),
  )

  return Result.sequence(results)
}
