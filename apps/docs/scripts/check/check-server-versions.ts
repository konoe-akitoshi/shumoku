import { access, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { searchIndexPath } from '../../src/lib/features/search/search'
import { parseArtifact } from '../generate/sync-server-versions'

type JsonRecord = Record<string, unknown>

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url))
const repositoryRoot = path.resolve(scriptDirectory, '../../../..')
const modelPath = path.join(repositoryRoot, 'apps/docs/.generated/server-versions.json')
const docsDist = path.join(repositoryRoot, 'apps/docs/dist')

function collectStrings(value: unknown): string[] {
  if (typeof value === 'string') return [value]
  if (Array.isArray(value)) return value.flatMap(collectStrings)
  if (typeof value !== 'object' || value === null) return []
  return Object.values(value as JsonRecord).flatMap(collectStrings)
}

async function exists(filePath: string): Promise<boolean> {
  return access(filePath).then(
    () => true,
    () => false,
  )
}

const value: unknown = JSON.parse(await readFile(modelPath, 'utf8'))
if (typeof value !== 'object' || value === null || Array.isArray(value)) {
  throw new Error('server-versions.json must be an object')
}
const model = value as JsonRecord
if (model['schemaVersion'] !== 1 || !Array.isArray(model['versions'])) {
  throw new Error('server-versions.json has an unsupported schema')
}
const aliases = model['aliases']
if (typeof aliases !== 'object' || aliases === null || Array.isArray(aliases)) {
  throw new Error('server-versions.json has invalid aliases')
}
const aliasRecord = aliases as JsonRecord
const artifacts = model['versions'].map((artifact, index) =>
  parseArtifact(artifact, `server-versions.json versions[${index}]`),
)
const byVersion = new Map(artifacts.map((artifact) => [artifact.release.version, artifact]))

for (const [alias, expectedChannel] of [
  ['latest', 'stable'],
  ['beta', 'beta'],
  ['next', 'development'],
] as const) {
  const version = aliasRecord[alias]
  if (version === undefined) continue
  if (typeof version !== 'string') throw new Error(`${alias} alias must be a string`)
  const artifact = byVersion.get(version)
  if (!artifact) throw new Error(`${alias} alias points to missing Server docs ${version}`)
  if (artifact.release.channel !== expectedChannel) {
    throw new Error(
      `${alias} alias points to ${artifact.release.channel}, expected ${expectedChannel}`,
    )
  }
}

async function indexedUrls(indexFile: string): Promise<Set<string>> {
  const parsed: unknown = JSON.parse(await readFile(indexFile, 'utf8'))
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error(`${indexFile}: invalid MiniSearch index`)
  }
  const stored = (parsed as JsonRecord)['storedFields']
  if (typeof stored !== 'object' || stored === null || Array.isArray(stored)) {
    throw new Error(`${indexFile}: missing storedFields`)
  }
  return new Set(
    Object.values(stored as Record<string, JsonRecord>)
      .map((entry) => entry['url'])
      .filter((url): url is string => typeof url === 'string'),
  )
}

const defaultIndexes = new Map(
  await Promise.all(
    (['en', 'ja'] as const).map(
      async (lang) =>
        [lang, await indexedUrls(path.join(docsDist, searchIndexPath(lang)))] as const,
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
    collectStrings(artifact).some((item) => item.includes('/blob/main/'))
  ) {
    throw new Error(`${version}: source links must use an immutable tag or commit`)
  }
  const inDefaultSearch =
    version === aliasRecord['latest'] || (!aliasRecord['latest'] && version === aliasRecord['beta'])
  for (const lang of ['en', 'ja'] as const) {
    const landing = path.join(docsDist, lang, 'server', `${version}.html`)
    if (!(await exists(landing))) throw new Error(`${version}: missing ${lang} Server landing`)
    const markdownPath = path.join(docsDist, lang, 'server', `${version}.md`)
    if (!(await exists(markdownPath))) {
      throw new Error(`${version}: missing ${lang} Server Markdown mirror`)
    }
    const markdown = await readFile(markdownPath, 'utf8')
    if (!markdown.includes(`Server documentation version: ${version}`)) {
      throw new Error(`${version}: ${lang} Markdown mirror does not name its version`)
    }
    const landingUrl = `/${lang}/server/${version}`
    const versionUrls = await indexedUrls(path.join(docsDist, searchIndexPath(lang, version)))
    if (!versionUrls.has(landingUrl)) {
      throw new Error(`${version}: ${lang} version search index is missing ${landingUrl}`)
    }
    const defaultUrls = defaultIndexes.get(lang)
    if (!defaultUrls || defaultUrls.has(landingUrl) !== inDefaultSearch) {
      throw new Error(`${version}: ${lang} page has the wrong default search index membership`)
    }
  }
}

const redirects = await readFile(path.join(docsDist, '_redirects'), 'utf8')
const defaultServer = aliasRecord['latest'] ?? aliasRecord['beta'] ?? aliasRecord['next']
if (typeof defaultServer === 'string') {
  for (const lang of ['en', 'ja']) {
    const rule = `/${lang}/server /${lang}/server/${defaultServer} 302`
    if (!redirects.includes(rule)) throw new Error(`Server: missing redirect rule "${rule}"`)
  }
}

if (typeof aliasRecord['beta'] === 'string') {
  for (const lang of ['en', 'ja']) {
    const rule = `/${lang}/server/beta /${lang}/server/${aliasRecord['beta']} 302`
    if (!redirects.includes(rule)) throw new Error(`beta: missing redirect rule "${rule}"`)
  }
}

console.log(
  `[docs] Server versions check passed (${artifacts.length} artifacts; aliases ${Object.keys(aliasRecord).join(', ') || 'none'})`,
)
