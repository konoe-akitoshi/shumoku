import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Result } from '@praha/byethrow'
import { ErrorFactory } from '@praha/error-factory'
import * as v from 'valibot'
import { Val } from 'valof'
import {
  ArtifactIntegrity,
  ArtifactIntegrityInputs,
  localeSchema,
  parseModel,
  sealSchema,
  ServerDocsChannel,
  ServerDocsRelease,
} from '../../src/lib/domain/model'

type JsonRecord = Record<string, unknown>

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url))
const REPOSITORY_ROOT = path.resolve(SCRIPT_DIRECTORY, '../../../..')
const GENERATED_ROOT = path.join(REPOSITORY_ROOT, 'apps/docs/.generated')
const DEFAULT_ARTIFACT = path.join(GENERATED_ROOT, 'server-artifact.json')
const OUTPUT_PATH = path.join(GENERATED_ROOT, 'server-versions.json')

export class ArtifactDigestMismatchError extends ErrorFactory({
  name: 'ArtifactDigestMismatchError',
  message: ({ context }) => `${context}: content digest mismatch`,
  fields: ErrorFactory.fields<{ context: string }>(),
}) {}

const CHANNEL_SCHEMA = sealSchema(
  v.picklist(['development', 'beta', 'stable']),
  ServerDocsChannel.seal,
)

const ARTIFACT_RELEASE_SCHEMA = sealSchema(
  v.object({
    version: v.string(),
    productVersion: v.string(),
    channel: CHANNEL_SCHEMA,
    tag: v.nullable(v.string()),
    sourceCommit: v.string(),
  }),
  ServerDocsRelease.seal.nocopy,
)

const ARTIFACT_INTEGRITY_SCHEMA = sealSchema(
  v.object({
    algorithm: v.literal('sha256'),
    inputs: v.pipe(
      v.record(v.string(), v.string()),
      v.transform((record) => ArtifactIntegrityInputs.fromEntries(Object.entries(record))),
    ),
    contentDigest: v.string(),
  }),
  ArtifactIntegrity.seal.nocopy,
)

const LEGACY_DOCUMENT_SCHEMA = v.object({
  id: v.string(),
  owner: v.string(),
  route: v.string(),
  locale: localeSchema,
  title: v.string(),
  description: v.string(),
  file: v.string(),
  manifest: v.string(),
  body: v.string(),
})

const V2_ARTIFACT_SCHEMA = v.looseObject({
  schemaVersion: v.literal(2),
  product: v.literal('server'),
  release: ARTIFACT_RELEASE_SCHEMA,
  integrity: ARTIFACT_INTEGRITY_SCHEMA,
})

const V1_ARTIFACT_SCHEMA = v.looseObject({
  schemaVersion: v.literal(1),
  product: v.literal('server'),
  release: ARTIFACT_RELEASE_SCHEMA,
  integrity: ARTIFACT_INTEGRITY_SCHEMA,
  documents: v.array(LEGACY_DOCUMENT_SCHEMA),
})

const RAW_ARTIFACT_SCHEMA = v.union([V2_ARTIFACT_SCHEMA, V1_ARTIFACT_SCHEMA])

const GITHUB_RELEASE_SCHEMA = v.object({
  tag_name: v.string(),
  prerelease: v.boolean(),
  draft: v.boolean(),
  assets: v.array(
    v.object({
      name: v.string(),
      browser_download_url: v.string(),
    }),
  ),
})

const GITHUB_RELEASES_SCHEMA = v.array(GITHUB_RELEASE_SCHEMA)

export type ServerDocsArtifact = Val<
  'ServerDocsArtifact',
  {
    schemaVersion: 2
    product: 'server'
    release: ServerDocsRelease
    integrity: ArtifactIntegrity
    contentJson: string
  }
>
export const ServerDocsArtifact = Val.companion<ServerDocsArtifact>()
  .implSeal((artifact, seal): Result.Result<ServerDocsArtifact, ArtifactDigestMismatchError> => {
    const expectedDigest = sha256(artifact.contentJson)
    if (expectedDigest !== artifact.integrity.contentDigest) {
      return Result.fail(
        new ArtifactDigestMismatchError({ context: `Server ${artifact.release.version}` }),
      )
    }

    return Result.succeed(seal(artifact))
  })
  .impl(() => ({
    toRecord: (artifact): JsonRecord => ({
      ...(JSON.parse(artifact.contentJson) as JsonRecord),
      integrity: artifact.integrity,
    }),
  }))
  .build()

// The versions that `SHUMOKU_DOCS_SERVER_RELEASES=fixtures` builds beside next: an archived stable,
// the latest stable and a beta, made from the current artifact without network access.
export const fixtureVersions = ['0.0.1', '0.0.2', '0.0.3-beta.1']

export function parseArtifact(value: unknown, context: string): ServerDocsArtifact {
  const parsed = parseModel(RAW_ARTIFACT_SCHEMA, value, context)
  if (Result.isFailure(parsed)) throw parsed.error

  const artifact = parsed.value
  // Preserve original JSON key order from `value` so `sha256(contentJson)` matches `contentDigest`.
  const rawContentJson = JSON.stringify(artifactContent(value as JsonRecord))
  if (artifact.schemaVersion === 2) {
    const verified = ServerDocsArtifact.seal({
      schemaVersion: 2,
      product: 'server',
      release: artifact.release,
      integrity: artifact.integrity,
      contentJson: rawContentJson,
    })
    if (Result.isFailure(verified)) {
      throw new ArtifactDigestMismatchError({ context })
    }

    return verified.value
  }

  if (sha256(rawContentJson) !== artifact.integrity.contentDigest) {
    throw new ArtifactDigestMismatchError({ context })
  }

  const pages = artifact.documents.map((document) => ({
    id: document.id,
    owner: document.owner,
    route: document.route,
    kind: document.route === 'overview' ? 'overview' : 'guide',
    audience: 'user',
    publication: 'public',
    searchable: true,
    canonicalLocale: document.locale,
    title: { [document.locale]: document.title },
    description: { [document.locale]: document.description },
    sources: {
      [document.locale]: {
        locale: document.locale,
        file: document.file,
        body: document.body,
      },
    },
  }))
  const { documents: _documents, integrity: _integrity, ...legacyContent } = value as JsonRecord
  const normalizedContent = { ...legacyContent, schemaVersion: 2 as const, pages }
  const normalizedContentJson = JSON.stringify(normalizedContent)
  const verified = ServerDocsArtifact.seal({
    schemaVersion: 2,
    product: 'server',
    release: artifact.release,
    integrity: ArtifactIntegrity.patch(artifact.integrity, (draft) => {
      draft.contentDigest = sha256(normalizedContentJson)
    }),
    contentJson: normalizedContentJson,
  })
  if (Result.isFailure(verified)) {
    throw new ArtifactDigestMismatchError({ context })
  }

  return verified.value
}

export function compareServerVersions(left: string, right: string): number {
  const leftParts = versionParts(left)
  const rightParts = versionParts(right)
  for (const index of [0, 1, 2] as const) {
    if (leftParts[index] !== rightParts[index]) return leftParts[index] - rightParts[index]
  }
  const leftBeta = leftParts[3]
  const rightBeta = rightParts[3]
  if (leftBeta === rightBeta) return 0
  if (leftBeta === null) return 1
  if (rightBeta === null) return -1

  return leftBeta - rightBeta
}

export function fixtureArtifacts(source: JsonRecord): ServerDocsArtifact[] {
  return fixtureVersions.map((version) => {
    // A release links to its tag, as `generate-server-artifact.ts` writes one.
    const raw = parseModel(
      v.record(v.string(), v.unknown()),
      JSON.parse(
        JSON.stringify(source)
          .replaceAll('/server/next', `/server/${version}`)
          .replaceAll('/blob/main/', `/blob/server-v${version}/`),
      ),
      `fixture ${version}`,
    )
    if (Result.isFailure(raw)) throw raw.error

    const content = artifactContent(raw.value)
    const release = parseModel(ARTIFACT_RELEASE_SCHEMA, content['release'], `fixture ${version}`)
    if (Result.isFailure(release)) throw release.error

    content['release'] = {
      ...release.value,
      version,
      productVersion: version,
      channel: version.includes('beta') ? 'beta' : 'stable',
      tag: `server-v${version}`,
    }

    return parseArtifact(
      {
        ...content,
        integrity: {
          algorithm: 'sha256',
          inputs: {},
          contentDigest: sha256(JSON.stringify(content)),
        },
      },
      `fixture ${version}`,
    )
  })
}

export function createVersionsModel(artifacts: ServerDocsArtifact[]) {
  const byVersion = new Map<string, ServerDocsArtifact>()
  for (const artifact of artifacts) {
    if (byVersion.has(artifact.release.version)) {
      throw new Error(`Duplicate Server docs version ${artifact.release.version}`)
    }
    byVersion.set(artifact.release.version, artifact)
  }
  const versions = [...byVersion.values()].sort((left, right) => {
    if (left.release.channel === 'development') return -1
    if (right.release.channel === 'development') return 1
    return compareServerVersions(right.release.version, left.release.version)
  })
  const latest = versions.find((artifact) => artifact.release.channel === 'stable')?.release.version
  const beta = versions.find((artifact) => artifact.release.channel === 'beta')?.release.version
  const next = versions.find((artifact) => artifact.release.channel === 'development')?.release
    .version

  return {
    schemaVersion: 1,
    aliases: {
      ...(latest ? { latest } : {}),
      ...(beta ? { beta } : {}),
      ...(next ? { next } : {}),
    },
    versions: versions.map((artifact) => ServerDocsArtifact.toRecord(artifact)),
  }
}

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex')
}

function artifactContent(value: JsonRecord): JsonRecord {
  const { integrity: _integrity, ...content } = value

  return content
}

function versionParts(value: string): [number, number, number, number | null] {
  const match = value.match(/^(\d+)\.(\d+)\.(\d+)(?:-beta\.(\d+))?$/)
  if (!match) throw new Error(`Invalid Server release version ${value}`)

  return [
    Number(match[1]),
    Number(match[2]),
    Number(match[3]),
    match[4] === undefined ? null : Number(match[4]),
  ]
}

async function artifactFromFile(filePath: string): Promise<ServerDocsArtifact> {
  return parseArtifact(JSON.parse(await readFile(filePath, 'utf8')), filePath)
}

async function artifactFromUrl(url: string, context: string): Promise<ServerDocsArtifact> {
  const response = await fetch(url, { headers: { 'user-agent': 'shumoku-docs-build' } })
  if (!response.ok) throw new Error(`${context}: download failed with ${response.status}`)

  return parseArtifact(await response.json(), context)
}

async function githubArtifacts(): Promise<ServerDocsArtifact[]> {
  const repository = process.env['SHUMOKU_DOCS_GITHUB_REPOSITORY'] ?? 'konoe-akitoshi/shumoku'
  const releases: v.InferOutput<typeof GITHUB_RELEASES_SCHEMA> = []
  let page = 1
  while (true) {
    const response = await fetch(
      `https://api.github.com/repos/${repository}/releases?per_page=100&page=${page}`,
      {
        headers: {
          accept: 'application/vnd.github+json',
          'user-agent': 'shumoku-docs-build',
          ...(process.env['GITHUB_TOKEN']
            ? { authorization: `Bearer ${process.env['GITHUB_TOKEN']}` }
            : {}),
        },
      },
    )
    if (!response.ok) throw new Error(`GitHub releases request failed with ${response.status}`)
    const batchResult = parseModel(GITHUB_RELEASES_SCHEMA, await response.json(), 'GitHub releases')
    if (Result.isFailure(batchResult)) throw batchResult.error
    const batch = batchResult.value

    releases.push(...batch)
    if (batch.length < 100) break
    page += 1
  }

  const serverReleases = releases.filter(
    (release) => !release.draft && /^server-v\d+\.\d+\.\d+(?:-beta\.\d+)?$/.test(release.tag_name),
  )
  const artifacts: ServerDocsArtifact[] = []
  for (const release of serverReleases) {
    const version = release.tag_name.slice('server-v'.length)
    const assetName = `server-docs-${version}.json`
    const asset = release.assets.find((candidate) => candidate.name === assetName)
    // Releases predating docs artifacts have no pages to preserve.
    if (!asset) continue
    const artifact = await artifactFromUrl(asset.browser_download_url, assetName)
    if (
      artifact.release.tag !== release.tag_name ||
      artifact.release.version !== version ||
      artifact.release.channel !== (release.prerelease ? 'beta' : 'stable')
    ) {
      throw new Error(`${assetName}: release metadata does not match ${release.tag_name}`)
    }
    artifacts.push(artifact)
  }
  if (artifacts.length === 0) throw new Error('No Server docs release artifact is available')

  return artifacts
}

if (process.argv[1] === import.meta.filename) {
  const argumentsList = process.argv.slice(2)
  const releases = process.env['SHUMOKU_DOCS_SERVER_RELEASES']
  const artifacts =
    releases === 'github'
      ? await githubArtifacts()
      : releases === 'fixtures'
        ? [
            ...fixtureArtifacts(JSON.parse(await readFile(DEFAULT_ARTIFACT, 'utf8'))),
            await artifactFromFile(DEFAULT_ARTIFACT),
          ]
        : await Promise.all(
            (argumentsList.length > 0 ? argumentsList : [DEFAULT_ARTIFACT]).map((filePath) =>
              artifactFromFile(path.resolve(REPOSITORY_ROOT, filePath)),
            ),
          )
  if (process.env['SHUMOKU_DOCS_INCLUDE_NEXT'] === 'true') {
    if (!artifacts.some(({ release }) => release.version === 'next')) {
      artifacts.push(await artifactFromFile(DEFAULT_ARTIFACT))
    }
  }
  const model = createVersionsModel(artifacts)
  await writeFile(OUTPUT_PATH, `${JSON.stringify(model, null, 2)}\n`)
  console.log(
    `[docs] generated ${path.relative(REPOSITORY_ROOT, OUTPUT_PATH)} (${artifacts.map(({ release }) => release.version).join(', ')})`,
  )
}
