import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { Result } from '@praha/byethrow'
import { flow } from '@shumoku/utils'
import * as v from 'valibot'
import { Val } from 'valof'
import { DocumentError, parseFrontmatter } from '#lib/data/documents.ts'
import { listFiles, type ModelReadError, readText, sha256 } from '#lib/data/files.ts'
import { LocaleSchema } from '#lib/domain/site.ts'
import { parse, schemaFrom, type SchemaParseError, sealWith } from '#lib/shared/valibot.ts'

const GUIDES_DIRECTORY = 'apps/docs/content/server'
export const GUIDE_FILE_PATTERN = /\.guide\.(en|ja)\.md$/

export type ServerGuideSourceError = DocumentError | ModelReadError | SchemaParseError

const NonEmptyStringSchema = v.pipe(v.string(), v.nonEmpty())

const ServerGuideSourceSchema = v.object({
  file: v.string(),
  locale: LocaleSchema,
  slug: v.pipe(v.string(), v.startsWith('server/')),
  id: NonEmptyStringSchema,
  title: NonEmptyStringSchema,
  description: NonEmptyStringSchema,
  canonicalLocale: LocaleSchema,
  status: NonEmptyStringSchema,
  audience: NonEmptyStringSchema,
  owner: NonEmptyStringSchema,
  journey: v.optional(NonEmptyStringSchema, () => undefined),
  journeyFile: v.optional(NonEmptyStringSchema, () => undefined),
  canonicalDigest: v.optional(NonEmptyStringSchema, () => undefined),
  related: v.optional(v.array(v.string()), () => []),
  body: v.string(),
})

/** One language of a Server guide, as its file has it. */
export type ServerGuideSource = Val<
  'ServerGuideSource',
  v.InferOutput<typeof ServerGuideSourceSchema>
>
export const ServerGuideSource = Val.companion<ServerGuideSource>()
  .implSeal(sealWith<ServerGuideSource>()(ServerGuideSourceSchema))
  .implAssoc(({ seal }) => ({
    fromRaw: (
      value: unknown,
      context: string,
    ): Result.Result<ServerGuideSource, SchemaParseError> =>
      parse(schemaFrom(seal), value, context),
  }))
  .build()

const JourneySchema = v.object({
  id: v.string(),
  source: v.string(),
  steps: v.array(
    v.object({
      action: v.string(),
      anchor: v.optional(v.string(), () => undefined),
      value: v.optional(v.string(), () => undefined),
    }),
  ),
})

type Journey = Val<'Journey', v.InferOutput<typeof JourneySchema>>
const Journey = Val.companion<Journey>()
  .implSeal(sealWith<Journey>()(JourneySchema))
  .implAssoc(({ seal }) => ({
    fromRaw: (value: unknown, context: string): Result.Result<Journey, SchemaParseError> =>
      parse(schemaFrom(seal), value, context),
  }))
  .build()

/**
 * Every Server guide (`*.guide.{en,ja}.md` under `apps/docs/content/server/`), by language and
 * slug, each with the digest of its canonical guide. Checks that each translation matches that
 * digest and that each journey's anchors exist in the UI it names.
 */
export async function loadServerGuides(
  repositoryRoot: string,
): Result.ResultAsync<ServerGuideSource[], ServerGuideSourceError> {
  const files = await listFiles(path.join(repositoryRoot, GUIDES_DIRECTORY))
  if (Result.isFailure(files)) return files

  const guideFiles = files.value.filter((file) => GUIDE_FILE_PATTERN.test(file))
  const guides = await Result.sequence(guideFiles, (file) => readGuide(repositoryRoot, file))
  if (Result.isFailure(guides)) return guides

  const translations = Map.groupBy(guides.value, ({ id, slug }) => `${id}:${slug}`)

  return flow(
    Result.sequence([...translations.values()], checkTranslations),
    Result.map((groups) => groups.flat()),
    Result.andThrough((checked) =>
      Result.sequence(checked, (guide) => checkJourney(repositoryRoot, guide)),
    ),
    Result.map((checked) =>
      checked.sort((left, right) =>
        `${left.locale}/${left.slug}`.localeCompare(`${right.locale}/${right.slug}`),
      ),
    ),
  )
}

function readGuide(
  repositoryRoot: string,
  filePath: string,
): Result.ResultAsync<ServerGuideSource, ServerGuideSourceError> {
  const file = path.relative(repositoryRoot, filePath)

  return flow(
    readText(filePath),
    Result.andThen((contents) => parseFrontmatter(contents, file)),
    Result.andThen(({ metadata, body }) =>
      ServerGuideSource.fromRaw({ ...metadata, file, body }, file),
    ),
  )
}

/** The languages of one guide, with the digest of the canonical one, which each must match. */
function checkTranslations(
  guides: readonly ServerGuideSource[],
): Result.Result<readonly ServerGuideSource[], DocumentError | SchemaParseError> {
  const canonicalLocale = guides[0]?.canonicalLocale
  const canonical = guides.find(({ locale }) => locale === canonicalLocale)
  if (!canonical) {
    return Result.fail(
      new DocumentError({
        source: guides.map(({ file }) => file).join(', '),
        details: `missing canonical ${canonicalLocale} guide`,
      }),
    )
  }

  const canonicalDigest = sha256(canonical.body)

  return Result.sequence(guides, (guide) => {
    const fail = (details: string) =>
      Result.fail(new DocumentError({ source: guide.file, details }))
    if (guides.some((other) => other !== guide && other.locale === guide.locale)) {
      return fail(`duplicate ${guide.locale} guide for ${guide.id}`)
    }
    if (guide.canonicalLocale !== canonicalLocale) {
      return fail('canonicalLocale differs between translations')
    }
    if (guide !== canonical && guide.canonicalDigest !== canonicalDigest) {
      return fail(`translation is stale; set canonicalDigest to ${canonicalDigest} after review`)
    }

    return ServerGuideSource.patch(guide, (draft) => {
      draft.canonicalDigest = canonicalDigest
    })
  })
}

/** Checks that the journey a guide names matches the guide and anchors existing UI steps. */
async function checkJourney(
  repositoryRoot: string,
  { file, id, journey: journeyName, journeyFile }: ServerGuideSource,
): Result.ResultAsync<void, ServerGuideSourceError> {
  if (Boolean(journeyName) !== Boolean(journeyFile)) {
    return Result.fail(
      new DocumentError({
        source: file,
        details: 'journey and journeyFile must be declared together',
      }),
    )
  }
  if (!journeyName || !journeyFile) return Result.succeed()

  const journeyModule = await Result.try({
    try: () =>
      import(pathToFileURL(path.join(repositoryRoot, journeyFile)).href) as Promise<
        Record<string, unknown>
      >,
    catch: (cause) =>
      new DocumentError({ source: file, details: `cannot import ${journeyFile}`, cause }),
  })
  if (Result.isFailure(journeyModule)) return journeyModule

  const journey = Journey.fromRaw(journeyModule.value[journeyName], file)
  if (Result.isFailure(journey)) return journey

  if (journey.value.id !== id) {
    return Result.fail(
      new DocumentError({ source: file, details: 'guide id and journey id differ' }),
    )
  }

  const source = await readText(path.join(repositoryRoot, journey.value.source))
  if (Result.isFailure(source)) return source

  const missing = journey.value.steps.find(
    ({ anchor }) => anchor && !source.value.includes(`data-doc-step="${anchor}"`),
  )
  if (missing) {
    return Result.fail(
      new DocumentError({
        source: file,
        details: `journey anchor ${missing.anchor} is missing from ${journey.value.source}`,
      }),
    )
  }

  return Result.succeed()
}
