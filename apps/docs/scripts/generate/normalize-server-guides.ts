import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { Result } from '@praha/byethrow'
import * as v from 'valibot'
import { Val } from 'valof'
import { LocaleSchema } from '../../src/lib/domain/site'
import { parseWithContext, type SchemaParseError } from '../../src/lib/shared/valibot'

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url))
const REPOSITORY_ROOT = path.resolve(SCRIPT_DIRECTORY, '../../../..')
const GUIDES_ROOT = path.join(REPOSITORY_ROOT, 'apps/docs/content/server')
const OUTPUT_PATH = path.join(REPOSITORY_ROOT, 'apps/docs/.generated/server-guide-index.json')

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
  .implAssoc(({ seal }) => ({
    schema: () =>
      v.pipe(
        GuideMetadataSchema,
        v.transform((value) => seal.nocopy(value)),
      ),
    fromRaw: (value: unknown, context: string): Result.Result<GuideMetadata, SchemaParseError> =>
      parseWithContext(GuideMetadata.schema(), value, context),
  }))
  .build()

const JourneyStepSchema = v.object({
  action: v.string(),
  anchor: v.optional(v.string(), () => undefined),
  value: v.optional(v.string(), () => undefined),
})
type JourneyStep = Val<'JourneyStep', v.InferOutput<typeof JourneyStepSchema>>
const JourneyStep = Val.companion<JourneyStep>()
  .implAssoc(({ seal }) => ({
    schema: () =>
      v.pipe(
        JourneyStepSchema,
        v.transform((value) => seal.nocopy(value)),
      ),
  }))
  .build()

const JourneySchema = v.object({
  id: v.string(),
  source: v.string(),
  steps: v.array(JourneyStep.schema()),
})
type Journey = Val<'Journey', v.InferOutput<typeof JourneySchema>>
const Journey = Val.companion<Journey>()
  .implAssoc(({ seal }) => ({
    schema: () =>
      v.pipe(
        JourneySchema,
        v.transform((value) => seal.nocopy(value)),
      ),
    fromRaw: (value: unknown, context: string): Result.Result<Journey, SchemaParseError> =>
      parseWithContext(Journey.schema(), value, context),
  }))
  .build()

interface GuideSource {
  id: string
  title: string
  description: string
  locale: 'en' | 'ja'
  canonicalLocale: 'en' | 'ja'
  slug: string
  status: string
  audience: string
  owner: string
  journey: string | undefined
  journeyFile: string | undefined
  related: readonly string[]
  file: string
  canonicalDigest: string
}

async function collectGuides(directory: string): Promise<string[]> {
  const files: string[] = []
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue
    const entryPath = path.join(directory, entry.name)
    if (entry.isDirectory()) {
      files.push(...(await collectGuides(entryPath)))
    } else if (entry.isFile() && /\.guide\.(en|ja)\.md$/.test(entry.name)) {
      files.push(entryPath)
    }
  }

  return files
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

function digest(contents: string): string {
  return createHash('sha256').update(contents).digest('hex')
}

const parsedGuides = await Promise.all(
  (await collectGuides(GUIDES_ROOT)).sort().map(async (file) => {
    const parsed = parseFrontmatter(
      await readFile(file, 'utf8'),
      path.relative(REPOSITORY_ROOT, file),
    )
    return { ...parsed, file: path.relative(REPOSITORY_ROOT, file) }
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
  group.push(guide)
  groups.set(key, group)
}

const guides: GuideSource[] = []
for (const [key, group] of groups) {
  const canonicalLocale = group[0]?.metadata.canonicalLocale
  const canonical = group.find(({ metadata }) => metadata.locale === canonicalLocale)
  if (!canonical) throw new Error(`${key}: missing canonical ${canonicalLocale} guide`)
  const canonicalDigest = digest(canonical.body)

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

    if (Boolean(guide.metadata.journey) !== Boolean(guide.metadata.journeyFile)) {
      throw new Error(`${guide.file}: journey and journeyFile must be declared together`)
    }
    if (guide.metadata.journey && guide.metadata.journeyFile) {
      const journeyPath = path.join(REPOSITORY_ROOT, guide.metadata.journeyFile)
      const journeyModule = (await import(pathToFileURL(journeyPath).href)) as Record<
        string,
        unknown
      >
      const journey = Result.unwrap(
        Journey.fromRaw(journeyModule[guide.metadata.journey], guide.file),
      )

      if (journey.id !== guide.metadata.id) {
        throw new Error(`${guide.file}: guide id and journey id differ`)
      }
      const source = await readFile(path.join(REPOSITORY_ROOT, journey.source), 'utf8')
      for (const step of journey.steps) {
        if (step.anchor && !source.includes(`data-doc-step="${step.anchor}"`)) {
          throw new Error(
            `${guide.file}: journey anchor ${step.anchor} is missing from ${journey.source}`,
          )
        }
      }
    }

    guides.push({
      ...guide.metadata,
      file: guide.file,
      canonicalDigest,
    })
  }
}

await mkdir(path.dirname(OUTPUT_PATH), { recursive: true })
await writeFile(OUTPUT_PATH, `${JSON.stringify({ schemaVersion: 1, guides }, null, 2)}\n`)
console.log(
  `[docs] generated ${path.relative(REPOSITORY_ROOT, OUTPUT_PATH)} (${guides.length} localized Server guides)`,
)
