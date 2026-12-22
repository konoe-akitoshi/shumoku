import path from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { Result } from '@praha/byethrow'
import { flow } from '@shumoku/utils'
import * as v from 'valibot'
import { Val } from 'valof'
import { DocumentError, parseFrontmatter } from '#lib/data/documents.ts'
import { listFiles, type ModelLoadError, readJsonFile, readText } from '#lib/data/files.ts'
import { GUIDE_FILE_PATTERN } from '#lib/data/server-guides.ts'
import {
  DocumentAudienceSchema,
  DocumentKindSchema,
  DocumentOwnerSchema,
  DocumentPublicationSchema,
  RepositoryDocsModel,
  RepositoryPage,
} from '#lib/domain/repository.ts'
import { LocaleSchema } from '#lib/domain/site.ts'
import {
  optionalField,
  parse,
  schemaFrom,
  type SchemaParseError,
  sealWith,
} from '#lib/shared/valibot.ts'

// Reads the documents the site renders from the repository: the Markdown under `apps/docs/content/`
// (metadata in frontmatter, owner from the first directory) and the files `apps/docs/docs.manifest.json`
// lists, which stay where GitHub and npm show them. Server guides (`*.guide.{en,ja}.md`) are read
// by `server-guides.ts` instead. Plain TypeScript: the site's loaders and the generation
// scripts both use it.

const CONTENT_DIRECTORY = 'apps/docs/content'
const MANIFEST_FILE = 'apps/docs/docs.manifest.json'

export type RepositorySourceError = ModelLoadError | DocumentError

const NonBlankStringSchema = v.pipe(
  v.string(),
  v.check((value) => value.trim() !== '', 'must be a non-empty string'),
)

const SourceDocumentSchema = v.object({
  id: NonBlankStringSchema,
  owner: DocumentOwnerSchema,
  route: v.pipe(
    v.string(),
    v.transform((value) => value.replace(/^\/+|\/+$/g, '')),
    NonBlankStringSchema,
  ),
  locale: LocaleSchema,
  canonicalLocale: optionalField(LocaleSchema),
  title: NonBlankStringSchema,
  description: NonBlankStringSchema,
  kind: optionalField(DocumentKindSchema),
  audience: optionalField(DocumentAudienceSchema),
  publication: optionalField(DocumentPublicationSchema),
  searchable: optionalField(v.boolean()),
  file: v.string(),
  body: v.string(),
})
type SourceDocument = Val<'SourceDocument', v.InferOutput<typeof SourceDocumentSchema>>
const SourceDocument = Val.companion<SourceDocument>()
  .implSeal(sealWith<SourceDocument>()(SourceDocumentSchema))
  .impl(() => ({
    /** What every locale of a page must agree on, with the defaults filled in. */
    pageMetadata: (document) => ({
      owner: document.owner,
      route: document.route,
      kind: document.kind ?? (document.route === 'overview' ? 'overview' : 'guide'),
      audience: document.audience ?? 'user',
      publication: document.publication ?? 'public',
      searchable: document.searchable ?? document.publication !== 'private',
      canonicalLocale: document.canonicalLocale ?? document.locale,
    }),
  }))
  .implAssoc(({ seal }) => ({
    fromRaw: (value: unknown, context: string): Result.Result<SourceDocument, SchemaParseError> =>
      parse(schemaFrom(seal), value, context),
  }))
  .build()

const ManifestSchema = v.object({
  schemaVersion: v.literal(2),
  documents: v.array(v.looseObject({ source: NonBlankStringSchema })),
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
export function loadRepositoryPages(
  repositoryRoot: string,
): Result.ResultAsync<RepositoryPage[], RepositorySourceError> {
  return flow(
    Result.sequence([readManifestDocuments(repositoryRoot), readContentDocuments(repositoryRoot)]),
    Result.map((lists) => lists.flat()),
    Result.andThrough(checkRoutes),
    Result.andThen((documents) =>
      Result.sequence(
        documents.filter(
          ({ id }, index) => documents.findIndex((other) => other.id === id) === index,
        ),
        (first) =>
          mergeLocales(
            first,
            documents.filter(({ id }) => id === first.id),
          ),
      ),
    ),
    Result.map((pages) => [...pages].sort((left, right) => left.id.localeCompare(right.id))),
  )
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

/** Checks that no two pages share a route. */
function checkRoutes(documents: readonly SourceDocument[]): Result.Result<void, DocumentError> {
  const duplicate = documents.find(({ id, owner, route }, index) =>
    documents
      .slice(0, index)
      .some((other) => other.id !== id && other.owner === owner && other.route === route),
  )
  if (!duplicate) return Result.succeed()

  return Result.fail(
    new DocumentError({
      source: duplicate.file,
      details: `duplicate route ${duplicate.owner}/${duplicate.route}`,
    }),
  )
}

/** The page made of `documents`, one for each locale, of which `first` is the first. */
function mergeLocales(
  first: SourceDocument,
  documents: readonly SourceDocument[],
): Result.Result<RepositoryPage, DocumentError | SchemaParseError> {
  const metadata = SourceDocument.pageMetadata(first)
  const conflicting = documents.find(
    (document) => !isDeepStrictEqual(SourceDocument.pageMetadata(document), metadata),
  )
  if (conflicting) {
    return Result.fail(
      new DocumentError({
        source: conflicting.file,
        details: `owner, route and metadata must match ${first.file}`,
      }),
    )
  }
  const duplicate = documents.find(({ locale }, index) =>
    documents.slice(0, index).some((other) => other.locale === locale),
  )
  if (duplicate) {
    return Result.fail(
      new DocumentError({
        source: duplicate.file,
        details: `duplicate ${duplicate.locale} source for ${duplicate.id}`,
      }),
    )
  }

  return RepositoryPage.seal({
    id: first.id,
    ...metadata,
    title: Object.fromEntries(documents.map(({ locale, title }) => [locale, title])),
    description: Object.fromEntries(
      documents.map(({ locale, description }) => [locale, description]),
    ),
    sources: Object.fromEntries(
      documents.map(({ locale, file, body }) => [locale, { locale, file, body }]),
    ),
  })
}

async function readContentDocuments(
  repositoryRoot: string,
): Result.ResultAsync<SourceDocument[], RepositorySourceError> {
  const files = await listFiles(path.join(repositoryRoot, CONTENT_DIRECTORY))
  if (Result.isFailure(files)) return files

  const documents = files.value.filter(
    (file) => file.endsWith('.md') && !GUIDE_FILE_PATTERN.test(file),
  )

  return Result.sequence(documents, (filePath) => {
    const file = path.relative(repositoryRoot, filePath).split(path.sep).join('/')
    const owner = file.slice(CONTENT_DIRECTORY.length + 1).split('/')[0]

    return flow(
      readText(filePath),
      Result.andThen((contents) => parseFrontmatter(contents, file)),
      Result.andThen(({ metadata, body }) =>
        SourceDocument.fromRaw({ ...metadata, owner, file, body }, file),
      ),
    )
  })
}

async function readManifestDocuments(
  repositoryRoot: string,
): Result.ResultAsync<SourceDocument[], RepositorySourceError> {
  const manifest = await flow(
    readJsonFile(path.join(repositoryRoot, MANIFEST_FILE)),
    Result.andThen((raw) => parse(ManifestSchema, raw, MANIFEST_FILE)),
  )
  if (Result.isFailure(manifest)) return manifest

  return Result.sequence(
    manifest.value.documents.map(async (entry, index) => {
      const source = `${MANIFEST_FILE}: documents[${index}]`
      const file = path.posix.normalize(entry.source)
      if (file.startsWith('..') || path.posix.isAbsolute(file)) {
        return Result.fail(
          new DocumentError({ source, details: `source escapes the repository: ${file}` }),
        )
      }

      return flow(
        readText(path.join(repositoryRoot, file)),
        Result.andThen((body) => SourceDocument.fromRaw({ ...entry, file, body }, source)),
      )
    }),
  )
}
