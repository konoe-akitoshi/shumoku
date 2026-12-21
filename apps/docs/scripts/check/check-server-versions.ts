import { access, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Result } from '@praha/byethrow'
import * as v from 'valibot'
import { parseModel, ServerVersionsModel } from '../../src/lib/domain/model'
import { SearchIndexPath } from '../../src/lib/features/search/search'
import { ServerDocsArtifact } from '../generate/sync-server-versions'

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url))
const REPOSITORY_ROOT = path.resolve(SCRIPT_DIRECTORY, '../../../..')
const MODEL_PATH = path.join(REPOSITORY_ROOT, 'apps/docs/.generated/server-versions.json')
const DOCS_DIST = path.join(REPOSITORY_ROOT, 'apps/docs/dist')

const RAW_VERSIONS_ENVELOPE_SCHEMA = v.object({
  versions: v.array(v.unknown()),
})

const MINI_SEARCH_INDEX_SCHEMA = v.object({
  storedFields: v.record(
    v.string(),
    v.looseObject({
      url: v.optional(v.unknown()),
    }),
  ),
})

function collectStrings(value: unknown): string[] {
  if (typeof value === 'string') return [value]
  if (Array.isArray(value)) return value.flatMap(collectStrings)
  if (typeof value !== 'object' || value === null) return []

  return Object.values(value as Record<string, unknown>).flatMap(collectStrings)
}

async function exists(filePath: string): Promise<boolean> {
  return access(filePath).then(
    () => true,
    () => false,
  )
}

async function indexedUrls(indexFile: string): Promise<Set<string>> {
  const parsed: unknown = JSON.parse(await readFile(indexFile, 'utf8'))
  const index = parseModel(MINI_SEARCH_INDEX_SCHEMA, parsed, indexFile)
  if (Result.isFailure(index)) throw index.error

  return new Set(
    Object.values(index.value.storedFields)
      .map((entry) => entry.url)
      .filter((url): url is string => typeof url === 'string'),
  )
}

const rawValue: unknown = JSON.parse(await readFile(MODEL_PATH, 'utf8'))
const modelResult = ServerVersionsModel.fromRaw(rawValue, MODEL_PATH)
if (Result.isFailure(modelResult)) throw modelResult.error
const model = modelResult.value

const rawEnvelope = parseModel(RAW_VERSIONS_ENVELOPE_SCHEMA, rawValue, MODEL_PATH)
if (Result.isFailure(rawEnvelope)) throw rawEnvelope.error

// Verify each raw artifact's contentDigest before Valibot strips unknown legacy keys.
const artifacts = rawEnvelope.value.versions.map((artifact, index) =>
  Result.unwrap(ServerDocsArtifact.fromRaw(artifact, `server-versions.json versions[${index}]`)),
)
const byVersion = new Map(artifacts.map((artifact) => [artifact.release.version, artifact]))

for (const [alias, expectedChannel] of [
  ['latest', 'stable'],
  ['beta', 'beta'],
  ['next', 'development'],
] as const) {
  const version = model.aliases[alias]
  if (version === undefined) continue
  const artifact = byVersion.get(version)
  if (!artifact) throw new Error(`${alias} alias points to missing Server docs ${version}`)
  if (artifact.release.channel !== expectedChannel) {
    throw new Error(
      `${alias} alias points to ${artifact.release.channel}, expected ${expectedChannel}`,
    )
  }
}

const defaultIndexes = new Map(
  await Promise.all(
    (['en', 'ja'] as const).map(
      async (lang) =>
        [
          lang,
          await indexedUrls(path.join(DOCS_DIST, SearchIndexPath.forScope(lang, undefined))),
        ] as const,
    ),
  ),
)

for (const artifact of artifacts) {
  const { version, channel, tag } = artifact.release
  if (channel === 'development') {
    if (version !== 'next' || tag !== null) throw new Error('development docs must use next')
  } else if (tag !== `server-v${version}`) {
    throw new Error(`${version}: tag and version do not match`)
  }
  // A release documents one commit. The working-tree artifact links to `main` when no commit is
  // configured (`documentationSourceCommit`).
  if (
    channel !== 'development' &&
    collectStrings(ServerDocsArtifact.toRecord(artifact)).some((item) =>
      item.includes('/blob/main/'),
    )
  ) {
    throw new Error(`${version}: source links must use an immutable tag or commit`)
  }
  const inDefaultSearch =
    version === model.aliases.latest || (!model.aliases.latest && version === model.aliases.beta)
  for (const lang of ['en', 'ja'] as const) {
    const landing = path.join(DOCS_DIST, lang, 'server', `${version}.html`)
    if (!(await exists(landing))) throw new Error(`${version}: missing ${lang} Server landing`)
    const markdownPath = path.join(DOCS_DIST, lang, 'server', `${version}.md`)
    if (!(await exists(markdownPath))) {
      throw new Error(`${version}: missing ${lang} Server Markdown mirror`)
    }
    const markdown = await readFile(markdownPath, 'utf8')
    if (!markdown.includes(`Server documentation version: ${version}`)) {
      throw new Error(`${version}: ${lang} Markdown mirror does not name its version`)
    }
    const landingUrl = `/${lang}/server/${version}`
    const versionUrls = await indexedUrls(
      path.join(DOCS_DIST, SearchIndexPath.forScope(lang, version)),
    )
    if (!versionUrls.has(landingUrl)) {
      throw new Error(`${version}: ${lang} version search index is missing ${landingUrl}`)
    }
    const defaultUrls = defaultIndexes.get(lang)
    if (!defaultUrls || defaultUrls.has(landingUrl) !== inDefaultSearch) {
      throw new Error(`${version}: ${lang} page has the wrong default search index membership`)
    }
  }
}

const redirects = await readFile(path.join(DOCS_DIST, '_redirects'), 'utf8')
const defaultServer = model.aliases.latest ?? model.aliases.beta ?? model.aliases.next
if (defaultServer !== undefined) {
  for (const lang of ['en', 'ja']) {
    const rule = `/${lang}/server /${lang}/server/${defaultServer} 302`
    if (!redirects.includes(rule)) throw new Error(`Server: missing redirect rule "${rule}"`)
  }
}

if (model.aliases.beta !== undefined) {
  for (const lang of ['en', 'ja']) {
    const rule = `/${lang}/server/beta /${lang}/server/${model.aliases.beta} 302`
    if (!redirects.includes(rule)) throw new Error(`beta: missing redirect rule "${rule}"`)
  }
}

const presentAliases = (['latest', 'beta', 'next'] as const).filter(
  (alias) => model.aliases[alias] !== undefined,
)
console.log(
  `[docs] Server versions check passed (${artifacts.length} artifacts; aliases ${presentAliases.join(', ') || 'none'})`,
)
