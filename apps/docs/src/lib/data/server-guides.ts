import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { Result } from '@praha/byethrow'
import { ErrorFactory } from '@praha/error-factory'
import { flow, pipe } from '@shumoku/utils'
import * as v from 'valibot'
import { Val } from 'valof'
import { ModelReadError } from '#lib/data/loaders.ts'
import { LocaleSchema } from '#lib/domain/site.ts'
import {
  parseWithContext,
  schemaFrom,
  type SealInput,
  type SchemaParseError,
} from '#lib/shared/valibot.ts'

const GUIDES_DIRECTORY = 'apps/docs/content/server'

export class ServerGuideError extends ErrorFactory({
  name: 'ServerGuideError',
  message: ({ file, details }) => `${file}: ${details}`,
  fields: ErrorFactory.fields<{ file: string; details: string }>(),
}) {}

export type ServerGuideIndexError = ServerGuideError | ModelReadError | SchemaParseError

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
  const files = await collectGuides(path.join(repositoryRoot, GUIDES_DIRECTORY))
  if (Result.isFailure(files)) return files

  const parsedGuides = await Result.sequence(files.value.sort(), async (file) => {
    const relative = path.relative(repositoryRoot, file)

    return flow(
      readText(file),
      Result.andThen((contents) => parseFrontmatter(contents, relative)),
      Result.map((parsed) => ({ ...parsed, file: relative })),
    )
  })
  if (Result.isFailure(parsedGuides)) return parsedGuides

  const groups = new Map<string, typeof parsedGuides.value>()
  for (const guide of parsedGuides.value) {
    const key = `${guide.metadata.id}:${guide.metadata.slug}`
    const group = groups.get(key) ?? []
    if (group.some(({ metadata }) => metadata.locale === guide.metadata.locale)) {
      return Result.fail(
        new ServerGuideError({
          file: guide.file,
          details: `duplicate ${guide.metadata.locale} guide for ${guide.metadata.id}`,
        }),
      )
    }
    groups.set(key, [...group, guide])
  }

  const guides = []
  for (const [key, group] of groups) {
    const canonicalLocale = group[0]?.metadata.canonicalLocale
    const canonical = group.find(({ metadata }) => metadata.locale === canonicalLocale)
    if (!canonical) {
      return Result.fail(
        new ServerGuideError({ file: key, details: `missing canonical ${canonicalLocale} guide` }),
      )
    }
    const canonicalDigest = sha256(canonical.body)

    for (const guide of group) {
      if (guide.metadata.canonicalLocale !== canonicalLocale) {
        return Result.fail(
          new ServerGuideError({
            file: guide.file,
            details: `canonicalLocale differs within ${key}`,
          }),
        )
      }
      if (
        guide.metadata.locale !== canonicalLocale &&
        guide.metadata.canonicalDigest !== canonicalDigest
      ) {
        return Result.fail(
          new ServerGuideError({
            file: guide.file,
            details: `translation is stale; set canonicalDigest to ${canonicalDigest} after review`,
          }),
        )
      }
      const journey = await checkJourney(repositoryRoot, guide.metadata, guide.file)
      if (Result.isFailure(journey)) return journey

      guides.push({ ...guide.metadata, file: guide.file, canonicalDigest })
    }
  }

  return Result.succeed({ schemaVersion: 1, guides })
}

async function collectGuides(directory: string): Result.ResultAsync<string[], ModelReadError> {
  const entries = await Result.try({
    try: () => readdir(directory, { withFileTypes: true }),
    catch: (cause) => new ModelReadError({ filePath: directory, cause }),
  })
  if (Result.isFailure(entries)) return entries

  return pipe(
    await Result.sequence(
      entries.value.filter((entry) => entry.name !== 'node_modules' && !entry.name.startsWith('.')),
      (entry) => {
        const entryPath = path.join(directory, entry.name)
        if (entry.isDirectory()) return collectGuides(entryPath)

        return Result.succeed(
          entry.isFile() && /\.guide\.(en|ja)\.md$/.test(entry.name) ? [entryPath] : [],
        )
      },
    ),
    Result.map((nested) => nested.flat()),
  )
}

function parseFrontmatter(
  contents: string,
  file: string,
): Result.Result<{ metadata: GuideMetadata; body: string }, ServerGuideError | SchemaParseError> {
  const match = contents.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/)
  const frontmatter = match?.[1]
  const body = match?.[2]
  if (frontmatter === undefined || body === undefined) {
    return Result.fail(
      new ServerGuideError({ file, details: 'guide must contain YAML frontmatter' }),
    )
  }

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
    if (!field) {
      return Result.fail(
        new ServerGuideError({ file, details: `unsupported frontmatter line: ${line}` }),
      )
    }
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

  return pipe(
    GuideMetadata.fromRaw(
      {
        ...Object.fromEntries(values),
        ...(lists.has('related') ? { related: lists.get('related') } : {}),
      },
      file,
    ),
    Result.map((metadata) => ({ metadata, body })),
  )
}

/** Checks that the journey `metadata` names matches the guide and anchors existing UI steps. */
async function checkJourney(
  repositoryRoot: string,
  metadata: GuideMetadata,
  file: string,
): Result.ResultAsync<void, ServerGuideIndexError> {
  if (Boolean(metadata.journey) !== Boolean(metadata.journeyFile)) {
    return Result.fail(
      new ServerGuideError({ file, details: 'journey and journeyFile must be declared together' }),
    )
  }
  if (!metadata.journey || !metadata.journeyFile) return Result.succeed()

  const journeyName = metadata.journey
  const journeyFile = metadata.journeyFile
  const journeyModule = await Result.try({
    try: () =>
      import(pathToFileURL(path.join(repositoryRoot, journeyFile)).href) as Promise<
        Record<string, unknown>
      >,
    catch: (cause) =>
      new ServerGuideError({ file, details: `cannot import ${journeyFile}`, cause }),
  })
  if (Result.isFailure(journeyModule)) return journeyModule

  const journey = Journey.fromRaw(journeyModule.value[journeyName], file)
  if (Result.isFailure(journey)) return journey

  if (journey.value.id !== metadata.id) {
    return Result.fail(new ServerGuideError({ file, details: 'guide id and journey id differ' }))
  }

  const source = await readText(path.join(repositoryRoot, journey.value.source))
  if (Result.isFailure(source)) return source

  const missing = journey.value.steps.find(
    ({ anchor }) => anchor && !source.value.includes(`data-doc-step="${anchor}"`),
  )
  if (missing) {
    return Result.fail(
      new ServerGuideError({
        file,
        details: `journey anchor ${missing.anchor} is missing from ${journey.value.source}`,
      }),
    )
  }

  return Result.succeed()
}

function readText(filePath: string): Result.ResultAsync<string, ModelReadError> {
  return Result.try({
    try: () => readFile(filePath, 'utf8'),
    catch: (cause) => new ModelReadError({ filePath, cause }),
  })
}

function sha256(contents: string): string {
  return createHash('sha256').update(contents).digest('hex')
}
