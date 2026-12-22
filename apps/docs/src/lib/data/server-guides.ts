import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import * as v from 'valibot'
import { Val } from 'valof'
import { parseFrontmatter } from '#lib/data/documents.ts'
import { listFiles, sha256 } from '#lib/data/files.ts'
import { LocaleSchema } from '#lib/domain/site.ts'
import { parse, schemaFrom, sealWith } from '#lib/shared/valibot.ts'

const GUIDES_DIRECTORY = 'apps/docs/content/server'
export const GUIDE_FILE_PATTERN = /\.guide\.(en|ja)\.md$/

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
    fromRaw: (value: unknown, context: string): ServerGuideSource =>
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
    fromRaw: (value: unknown, context: string): Journey => parse(schemaFrom(seal), value, context),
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

  return ServerGuideSource.fromRaw({ ...metadata, file, body }, file)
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
  const journey = Journey.fromRaw(journeyModule[journeyName], file)
  if (journey.id !== id) throw new Error(`${file}: guide id and journey id differ`)

  const source = await readFile(path.join(repositoryRoot, journey.source), 'utf8')
  const missing = journey.steps.find(
    ({ anchor }) => anchor && !source.includes(`data-doc-step="${anchor}"`),
  )
  if (missing) {
    throw new Error(`${file}: journey anchor ${missing.anchor} is missing from ${journey.source}`)
  }
}
