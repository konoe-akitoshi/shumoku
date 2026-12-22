import path from 'node:path'
import { Result } from '@praha/byethrow'
import { ErrorFactory } from '@praha/error-factory'
import { flow, pipe } from '@shumoku/utils'
import * as v from 'valibot'
import { Val } from 'valof'
import {
  listFiles,
  type ModelLoadError,
  type ModelReadError,
  readJsonFile,
  readText,
} from '#lib/data/files.ts'
import { splitFrontmatter } from '#lib/data/frontmatter.ts'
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
  parseWithContext,
  schemaFrom,
  type SealInput,
  type SchemaParseError,
} from '#lib/shared/valibot.ts'

// Reads the documents the site renders from the repository: the Markdown under `apps/docs/content/`
// (metadata in frontmatter, owner from the first directory) and the files `apps/docs/docs.manifest.json`
// lists, which stay where GitHub and npm show them. Server guides (`*.guide.{en,ja}.md`) are read
// by `server-guides.ts` instead. Plain TypeScript: the site's loaders and the generation
// scripts both use it.

const CONTENT_DIRECTORY = 'apps/docs/content'
const MANIFEST_FILE = 'apps/docs/docs.manifest.json'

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

export type RepositorySourceError =
  | ModelLoadError
  | RepositoryFrontmatterError
  | RepositoryManifestError
  | RepositoryPageConflictError

const NonBlankStringSchema = v.pipe(
  v.string(),
  v.check((value) => value.trim() !== '', 'must be a non-empty string'),
)

const DocumentDeclarationSchema = v.object({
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
})
type DocumentDeclaration = Val<
  'DocumentDeclaration',
  v.InferOutput<typeof DocumentDeclarationSchema>
>
const DocumentDeclaration = Val.companion<DocumentDeclaration>()
  .implSeal(
    (
      value: SealInput<typeof DocumentDeclarationSchema>,
      seal,
    ): Result.Result<DocumentDeclaration, SchemaParseError> =>
      pipe(
        parseWithContext(DocumentDeclarationSchema, value, 'DocumentDeclaration'),
        Result.map(seal),
      ),
  )
  .implAssoc(({ seal }) => ({
    fromRaw: (
      value: unknown,
      context: string,
    ): Result.Result<DocumentDeclaration, SchemaParseError> =>
      parseWithContext(schemaFrom(seal), value, context),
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
      return Result.fail(
        new RepositoryPageConflictError({
          file,
          details: `localized page ${document.id} has inconsistent metadata`,
        }),
      )
    }

    const { locale } = document
    if (existing?.sources[locale]) {
      return Result.fail(
        new RepositoryPageConflictError({
          file,
          details: `duplicate ${locale} source for ${document.id}`,
        }),
      )
    }

    const page = RepositoryPage.seal({
      id: document.id,
      owner: document.owner,
      route: document.route,
      ...metadata,
      title: { ...existing?.title, [locale]: document.title },
      description: { ...existing?.description, [locale]: document.description },
      sources: { ...existing?.sources, [locale]: { locale, file, body } },
    })
    if (Result.isFailure(page)) return page

    pages.set(document.id, page.value)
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

/** Splits `key: value` frontmatter from the body. `true` and `false` become booleans. */
function parseFrontmatter(
  contents: string,
  file: string,
): Result.Result<{ metadata: Record<string, unknown>; body: string }, RepositoryFrontmatterError> {
  const split = splitFrontmatter(contents)
  if (!split) {
    return Result.fail(
      new RepositoryFrontmatterError({
        file,
        details: 'document must start with YAML frontmatter',
      }),
    )
  }

  const entries: Array<readonly [string, string | boolean]> = []
  for (const line of split.lines) {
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

  return Result.succeed({ metadata: Object.fromEntries(entries), body: split.body })
}

async function readContentDocuments(
  repositoryRoot: string,
): Result.ResultAsync<
  Array<{ declaration: DocumentDeclaration; file: string; body: string }>,
  ModelReadError | RepositoryFrontmatterError | SchemaParseError
> {
  const files = await listFiles(path.join(repositoryRoot, CONTENT_DIRECTORY))
  if (Result.isFailure(files)) return files

  const documents = files.value.filter(
    (file) => file.endsWith('.md') && !GUIDE_FILE_PATTERN.test(file),
  )

  return Result.sequence(
    documents.map(async (filePath) => {
      const file = path.relative(repositoryRoot, filePath).split(path.sep).join('/')
      const raw = await readText(filePath)
      if (Result.isFailure(raw)) return raw

      const split = parseFrontmatter(raw.value, file)
      if (Result.isFailure(split)) return split
      const { metadata, body } = split.value

      const owner = file.slice(CONTENT_DIRECTORY.length + 1).split('/')[0]

      return pipe(
        DocumentDeclaration.fromRaw({ ...metadata, owner }, file),
        Result.map((declaration) => ({ declaration, file, body })),
      )
    }),
  )
}

async function readManifestDocuments(
  repositoryRoot: string,
): Result.ResultAsync<
  Array<{ declaration: DocumentDeclaration; file: string; body: string }>,
  RepositoryManifestError | ModelLoadError
> {
  const manifestJson = await readJsonFile(path.join(repositoryRoot, MANIFEST_FILE))
  if (Result.isFailure(manifestJson)) return manifestJson

  const manifest = parseWithContext(ManifestSchema, manifestJson.value, MANIFEST_FILE)
  if (Result.isFailure(manifest)) return manifest

  return Result.sequence(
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

      const body = await readText(path.join(repositoryRoot, file))
      if (Result.isFailure(body)) return body

      return pipe(
        DocumentDeclaration.fromRaw(entry, context),
        Result.map((declaration) => ({ declaration, file, body: body.value })),
      )
    }),
  )
}
