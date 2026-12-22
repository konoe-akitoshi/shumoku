import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import * as v from 'valibot'
import { Val } from 'valof'
import { parseFrontmatter } from '#lib/data/documents.ts'
import { listFiles, readJsonFile } from '#lib/data/files.ts'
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
import { optionalField, parse, schemaFrom, sealWith } from '#lib/shared/valibot.ts'

// Reads the documents the site renders from the repository: the Markdown under `apps/docs/content/`
// (metadata in frontmatter, owner from the first directory) and the files `apps/docs/docs.manifest.json`
// lists, which stay where GitHub and npm show them. Server guides (`*.guide.{en,ja}.md`) are read
// by `server-guides.ts` instead. Plain TypeScript: the site's loaders and the generation
// scripts both use it.

const CONTENT_DIRECTORY = 'apps/docs/content'
const MANIFEST_FILE = 'apps/docs/docs.manifest.json'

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
    fromRaw: (value: unknown, context: string): SourceDocument =>
      parse(schemaFrom(seal), value, context),
  }))
  .build()

const ManifestSchema = v.object({
  schemaVersion: v.literal(2),
  documents: v.array(v.looseObject({ source: NonBlankStringSchema })),
})

/** The repository's documents, with the commit they link to. */
export async function loadRepositoryDocs(repositoryRoot: string): Promise<RepositoryDocsModel> {
  return RepositoryDocsModel.seal({
    sourceCommit: documentationSourceCommit() ?? 'main',
    pages: await loadRepositoryPages(repositoryRoot),
  })
}

/** Every document the site renders, sorted by id, each locale of a page merged into one. */
export async function loadRepositoryPages(repositoryRoot: string): Promise<RepositoryPage[]> {
  const lists = await Promise.all([
    readManifestDocuments(repositoryRoot),
    readContentDocuments(repositoryRoot),
  ])
  const documents = lists.flat()
  checkRoutes(documents)

  return [...Map.groupBy(documents, ({ id }) => id).values()]
    .flatMap((group) => (group[0] ? [mergeLocales(group[0], group)] : []))
    .sort((left, right) => left.id.localeCompare(right.id))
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
function checkRoutes(documents: readonly SourceDocument[]): void {
  const duplicate = documents.find(({ id, owner, route }, index) =>
    documents
      .slice(0, index)
      .some((other) => other.id !== id && other.owner === owner && other.route === route),
  )
  if (duplicate) {
    throw new Error(`${duplicate.file}: duplicate route ${duplicate.owner}/${duplicate.route}`)
  }
}

/** The page made of `documents`, one for each locale, of which `first` is the first. */
function mergeLocales(first: SourceDocument, documents: readonly SourceDocument[]): RepositoryPage {
  const metadata = SourceDocument.pageMetadata(first)
  const conflicting = documents.find(
    (document) => !isDeepStrictEqual(SourceDocument.pageMetadata(document), metadata),
  )
  if (conflicting) {
    throw new Error(`${conflicting.file}: owner, route and metadata must match ${first.file}`)
  }
  const duplicate = documents.find(({ locale }, index) =>
    documents.slice(0, index).some((other) => other.locale === locale),
  )
  if (duplicate) {
    throw new Error(`${duplicate.file}: duplicate ${duplicate.locale} source for ${duplicate.id}`)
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

async function readContentDocuments(repositoryRoot: string): Promise<SourceDocument[]> {
  const files = await listFiles(path.join(repositoryRoot, CONTENT_DIRECTORY))

  return Promise.all(
    files
      .filter((file) => file.endsWith('.md') && !GUIDE_FILE_PATTERN.test(file))
      .map(async (filePath) => {
        const file = path.relative(repositoryRoot, filePath).split(path.sep).join('/')
        const owner = file.slice(CONTENT_DIRECTORY.length + 1).split('/')[0]
        const { metadata, body } = parseFrontmatter(await readFile(filePath, 'utf8'), file)

        return SourceDocument.fromRaw({ ...metadata, owner, file, body }, file)
      }),
  )
}

async function readManifestDocuments(repositoryRoot: string): Promise<SourceDocument[]> {
  const { documents } = parse(
    ManifestSchema,
    await readJsonFile(path.join(repositoryRoot, MANIFEST_FILE)),
    MANIFEST_FILE,
  )

  return Promise.all(
    documents.map(async (entry, index) => {
      const source = `${MANIFEST_FILE}: documents[${index}]`
      const file = path.posix.normalize(entry.source)
      if (file.startsWith('..') || path.posix.isAbsolute(file)) {
        throw new Error(`${source}: source escapes the repository: ${file}`)
      }

      const body = await readFile(path.join(repositoryRoot, file), 'utf8')

      return SourceDocument.fromRaw({ ...entry, file, body }, source)
    }),
  )
}
