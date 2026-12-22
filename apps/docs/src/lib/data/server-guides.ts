import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { Result } from '@praha/byethrow'
import { pipe } from '@shumoku/utils'
import * as v from 'valibot'
import { Val } from 'valof'
import { LocaleSchema } from '#lib/domain/site.ts'
import {
  parseWithContext,
  schemaFrom,
  type SealInput,
  type SchemaParseError,
} from '#lib/shared/valibot.ts'

const GUIDES_DIRECTORY = 'apps/docs/content/server'

const NonEmptyStringSchema = v.pipe(v.string(), v.nonEmpty())

const GuideMetadataSchema = v.object({
  id: NonEmptyStringSchema,
  title: NonEmptyStringSchema,
  description: NonEmptyStringSchema,
  locale: LocaleSchema,
  canonicalLocale: LocaleSchema,
  slug: NonEmptyStringSchema,
  status: NonEmptyStringSchema,
  audience: NonEmptyStringSchema,
  owner: NonEmptyStringSchema,
  journey: v.optional(NonEmptyStringSchema, () => undefined),
  journeyFile: v.optional(NonEmptyStringSchema, () => undefined),
  canonicalDigest: v.optional(NonEmptyStringSchema, () => undefined),
  related: v.optional(v.array(v.string()), () => []),
})

type GuideMetadata = Val<'GuideMetadata', v.InferOutput<typeof GuideMetadataSchema>>
const GuideMetadata = Val.companion<GuideMetadata>()
  .implSeal(
    (
      value: SealInput<typeof GuideMetadataSchema>,
      seal,
    ): Result.Result<GuideMetadata, SchemaParseError> =>
      pipe(parseWithContext(GuideMetadataSchema, value, 'GuideMetadata'), Result.map(seal)),
  )
  .implAssoc(({ seal }) => ({
    fromRaw: (value: unknown, context: string): Result.Result<GuideMetadata, SchemaParseError> =>
      parseWithContext(schemaFrom(seal), value, context),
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
  .implSeal(
    (value: SealInput<typeof JourneySchema>, seal): Result.Result<Journey, SchemaParseError> =>
      pipe(parseWithContext(JourneySchema, value, 'Journey'), Result.map(seal)),
  )
  .implAssoc(({ seal }) => ({
    fromRaw: (value: unknown, context: string): Result.Result<Journey, SchemaParseError> =>
      parseWithContext(schemaFrom(seal), value, context),
  }))
  .build()

/**
 * The JSON of `.generated/server-guide-index.json`: the metadata of every Server guide
 * (`*.guide.{en,ja}.md` under `apps/docs/content/server/`). Checks that each translation matches
 * its canonical guide's digest and that each journey's anchors exist in the UI it names.
 */
export async function buildServerGuideIndex(repositoryRoot: string) {
  const parsedGuides = await Promise.all(
    (await collectGuides(path.join(repositoryRoot, GUIDES_DIRECTORY))).sort().map(async (file) => {
      const relative = path.relative(repositoryRoot, file)

      return { ...parseFrontmatter(await readFile(file, 'utf8'), relative), file: relative }
    }),
  )

  const groups = new Map<string, typeof parsedGuides>()
  for (const guide of parsedGuides) {
    const key = `${guide.metadata.id}:${guide.metadata.slug}`
    const group = groups.get(key) ?? []
    if (group.some(({ metadata }) => metadata.locale === guide.metadata.locale)) {
      throw new Error(
        `${guide.file}: duplicate ${guide.metadata.locale} guide for ${guide.metadata.id}`,
      )
    }
    groups.set(key, [...group, guide])
  }

  const guides = []
  for (const [key, group] of groups) {
    const canonicalLocale = group[0]?.metadata.canonicalLocale
    const canonical = group.find(({ metadata }) => metadata.locale === canonicalLocale)
    if (!canonical) throw new Error(`${key}: missing canonical ${canonicalLocale} guide`)
    const canonicalDigest = sha256(canonical.body)

    for (const guide of group) {
      if (guide.metadata.canonicalLocale !== canonicalLocale) {
        throw new Error(`${guide.file}: canonicalLocale differs within ${key}`)
      }
      if (
        guide.metadata.locale !== canonicalLocale &&
        guide.metadata.canonicalDigest !== canonicalDigest
      ) {
        throw new Error(
          `${guide.file}: translation is stale; set canonicalDigest to ${canonicalDigest} after review`,
        )
      }
      await checkJourney(repositoryRoot, guide.metadata, guide.file)

      guides.push({ ...guide.metadata, file: guide.file, canonicalDigest })
    }
  }

  return { schemaVersion: 1, guides }
}

async function collectGuides(directory: string): Promise<string[]> {
  const nested = await Promise.all(
    (await readdir(directory, { withFileTypes: true }))
      .filter((entry) => entry.name !== 'node_modules' && !entry.name.startsWith('.'))
      .map(async (entry) => {
        const entryPath = path.join(directory, entry.name)
        if (entry.isDirectory()) return collectGuides(entryPath)

        return entry.isFile() && /\.guide\.(en|ja)\.md$/.test(entry.name) ? [entryPath] : []
      }),
  )

  return nested.flat()
}

function parseFrontmatter(
  contents: string,
  file: string,
): { metadata: GuideMetadata; body: string } {
  const match = contents.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/)
  if (!match) throw new Error(`${file}: guide must contain YAML frontmatter`)
  const frontmatter = match[1]
  const body = match[2]
  if (frontmatter === undefined || body === undefined) throw new Error(`${file}: invalid guide`)

  const values = new Map<string, string>()
  const lists = new Map<string, string[]>()
  let activeList: string | undefined
  for (const line of frontmatter.split('\n')) {
    const listItem = line.match(/^\s+-\s+(.+)$/)
    if (listItem && activeList) {
      lists.get(activeList)?.push(listItem[1] ?? '')
      continue
    }
    const field = line.match(/^([A-Za-z][A-Za-z0-9]*):\s*(.*)$/)
    if (!field) throw new Error(`${file}: unsupported frontmatter line: ${line}`)
    const key = field[1]
    const value = field[2]
    if (!key || value === undefined) continue
    if (value === '') {
      activeList = key
      lists.set(key, [])
    } else {
      activeList = undefined
      values.set(key, value)
    }
  }

  const rawMetadata: Record<string, unknown> = {
    ...Object.fromEntries(values),
    ...(lists.has('related') ? { related: lists.get('related') } : {}),
  }
  const metadata = Result.unwrap(GuideMetadata.fromRaw(rawMetadata, file))

  return { metadata, body }
}

/** Checks that the journey `metadata` names matches the guide and anchors existing UI steps. */
async function checkJourney(
  repositoryRoot: string,
  metadata: GuideMetadata,
  file: string,
): Promise<void> {
  if (Boolean(metadata.journey) !== Boolean(metadata.journeyFile)) {
    throw new Error(`${file}: journey and journeyFile must be declared together`)
  }
  if (!metadata.journey || !metadata.journeyFile) return

  const journeyPath = path.join(repositoryRoot, metadata.journeyFile)
  const journeyModule = (await import(pathToFileURL(journeyPath).href)) as Record<string, unknown>
  const journey = Result.unwrap(Journey.fromRaw(journeyModule[metadata.journey], file))
  if (journey.id !== metadata.id) throw new Error(`${file}: guide id and journey id differ`)

  const source = await readFile(path.join(repositoryRoot, journey.source), 'utf8')
  for (const step of journey.steps) {
    if (step.anchor && !source.includes(`data-doc-step="${step.anchor}"`)) {
      throw new Error(`${file}: journey anchor ${step.anchor} is missing from ${journey.source}`)
    }
  }
}

function sha256(contents: string): string {
  return createHash('sha256').update(contents).digest('hex')
}
