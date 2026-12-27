import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { type } from 'arktype'
import { schema, Val } from 'valof'
import { parseFrontmatter } from '#lib/data/documents.ts'
import { listFiles, sha256 } from '#lib/data/files.ts'
import { LocaleSchema } from '#lib/domain/site.ts'
import { optionalField, parse, unwrap } from '#lib/shared/schema.ts'

const GUIDES_DIRECTORY = 'apps/docs/content/server'
export const GUIDE_FILE_PATTERN = /\.guide\.(en|ja)\.md$/

const NonEmptyStringSchema = type('string > 0')

const ServerGuideSourceSchema = type({
  file: 'string',
  locale: LocaleSchema,
  slug: type('string').narrow(
    (value, ctx) => value.startsWith('server/') || ctx.mustBe("start with 'server/'"),
  ),
  id: NonEmptyStringSchema,
  title: NonEmptyStringSchema,
  description: NonEmptyStringSchema,
  canonicalLocale: LocaleSchema,
  status: NonEmptyStringSchema,
  audience: NonEmptyStringSchema,
  owner: NonEmptyStringSchema,
  journey: optionalField(NonEmptyStringSchema),
  journeyFile: optionalField(NonEmptyStringSchema),
  canonicalDigest: optionalField(NonEmptyStringSchema),
  related: type('string[]').default(() => []),
  body: 'string',
})

/** One language of a Server guide, as its file has it. */
export type ServerGuideSource = Val<'ServerGuideSource', typeof ServerGuideSourceSchema.infer>
export const ServerGuideSource = Val.companion<ServerGuideSource>()
  .use(schema(ServerGuideSourceSchema, unwrap))
  .implAssoc(({ seal }) => ({
    parse: (value: unknown, context: string | undefined): ServerGuideSource =>
      seal(parse(ServerGuideSourceSchema, value, context)),
  }))
  .build()

const JourneySchema = type({
  id: 'string',
  source: 'string',
  steps: type({
    action: 'string',
    anchor: optionalField(type('string')),
    value: optionalField(type('string')),
  }).array(),
})

type Journey = Val<'Journey', typeof JourneySchema.infer>
const Journey = Val.companion<Journey>()
  .use(schema(JourneySchema, unwrap))
  .implAssoc(({ seal }) => ({
    parse: (value: unknown, context: string | undefined): Journey =>
      seal(parse(JourneySchema, value, context)),
  }))
  .build()

/**
 * Every Server guide (`*.guide.{en,ja}.md` under `apps/docs/content/server/`), by language and
 * slug, each with the digest of its canonical guide. Checks that each translation matches that
 * digest and that each journey's anchors exist in the UI it names.
 */
export async function loadServerGuides(repositoryRoot: string): Promise<ServerGuideSource[]> {
  const files = await listFiles(path.join(repositoryRoot, GUIDES_DIRECTORY))
  const guides = await Promise.all(
    files
      .filter((file) => GUIDE_FILE_PATTERN.test(file))
      .map((file) => readGuide(repositoryRoot, file)),
  )
  const checked = [...Map.groupBy(guides, ({ id, slug }) => `${id}:${slug}`).values()].flatMap(
    checkTranslations,
  )
  await Promise.all(checked.map((guide) => checkJourney(repositoryRoot, guide)))

  return checked.sort((left, right) =>
    `${left.locale}/${left.slug}`.localeCompare(`${right.locale}/${right.slug}`),
  )
}

async function readGuide(repositoryRoot: string, filePath: string): Promise<ServerGuideSource> {
  const file = path.relative(repositoryRoot, filePath)
  const { metadata, body } = parseFrontmatter(await readFile(filePath, 'utf8'), file)

  return ServerGuideSource.parse({ ...metadata, file, body }, file)
}

/** The languages of one guide, with the digest of the canonical one, which each must match. */
function checkTranslations(guides: readonly ServerGuideSource[]): ServerGuideSource[] {
  const canonicalLocale = guides[0]?.canonicalLocale
  const canonical = guides.find(({ locale }) => locale === canonicalLocale)
  if (!canonical) {
    const files = guides.map(({ file }) => file).join(', ')
    throw new Error(`${files}: missing canonical ${canonicalLocale} guide`)
  }

  const canonicalDigest = sha256(canonical.body)

  return guides.map((guide) => {
    if (guides.some((other) => other !== guide && other.locale === guide.locale)) {
      throw new Error(`${guide.file}: duplicate ${guide.locale} guide for ${guide.id}`)
    }
    if (guide.canonicalLocale !== canonicalLocale) {
      throw new Error(`${guide.file}: canonicalLocale differs between translations`)
    }
    if (guide !== canonical && guide.canonicalDigest !== canonicalDigest) {
      throw new Error(
        `${guide.file}: translation is stale; set canonicalDigest to ${canonicalDigest} after review`,
      )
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
): Promise<void> {
  if (Boolean(journeyName) !== Boolean(journeyFile)) {
    throw new Error(`${file}: journey and journeyFile must be declared together`)
  }
  if (!journeyName || !journeyFile) return

  const journeyModule: Record<string, unknown> = await import(
    pathToFileURL(path.join(repositoryRoot, journeyFile)).href
  ).catch((cause: unknown) => {
    throw new Error(`${file}: cannot import ${journeyFile}`, { cause })
  })
  const journey = Journey.parse(journeyModule[journeyName], file)
  if (journey.id !== id) throw new Error(`${file}: guide id and journey id differ`)

  const source = await readFile(path.join(repositoryRoot, journey.source), 'utf8')
  const missing = journey.steps.find(
    ({ anchor }) => anchor && !source.includes(`data-doc-step="${anchor}"`),
  )
  if (missing) {
    throw new Error(`${file}: journey anchor ${missing.anchor} is missing from ${journey.source}`)
  }
}
