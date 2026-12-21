import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempDisposable, readdir, readFile, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { Result } from '@praha/byethrow'
import { ErrorFactory } from '@praha/error-factory'
import { pipe } from '@shumoku/utils'
import * as v from 'valibot'
import { Val } from 'valof'
import {
  ArtifactIntegrity,
  ArtifactIntegrityInputs,
  type ModelParseError,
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
const RELEASES_REPOSITORY = 'https://github.com/konoe-akitoshi/shumoku.git'
const RELEASES_BRANCH = 'server-docs'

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

const ARTIFACT_SCHEMA = v.looseObject({
  schemaVersion: v.literal(2),
  product: v.literal('server'),
  release: ARTIFACT_RELEASE_SCHEMA,
  integrity: ARTIFACT_INTEGRITY_SCHEMA,
})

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
  .implAssoc(({ seal }) => ({
    fromRaw: (
      value: unknown,
      context: string,
    ): Result.Result<ServerDocsArtifact, ModelParseError | ArtifactDigestMismatchError> => {
      const parsed = parseModel(ARTIFACT_SCHEMA, value, context)
      if (Result.isFailure(parsed)) return parsed

      return pipe(
        seal({
          schemaVersion: 2,
          product: 'server',
          release: parsed.value.release,
          integrity: parsed.value.integrity,
          // Preserve original JSON key order from `value` so `sha256(contentJson)` matches `contentDigest`.
          contentJson: JSON.stringify(artifactContent(value as JsonRecord)),
        }),
        Result.mapError(() => new ArtifactDigestMismatchError({ context })),
      )
    },
  }))
  .build()

// The versions that `SHUMOKU_DOCS_SERVER_RELEASES=fixtures` builds beside next: an archived stable,
// the latest stable and a beta, made from the current artifact without network access.
export const fixtureVersions = ['0.0.1', '0.0.2', '0.0.3-beta.1']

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

    return Result.unwrap(
      ServerDocsArtifact.fromRaw(
        {
          ...content,
          integrity: {
            algorithm: 'sha256',
            inputs: {},
            contentDigest: sha256(JSON.stringify(content)),
          },
        },
        `fixture ${version}`,
      ),
    )
  })
}

// Clones into a temporary directory, because a shallow fetch into the checkout that builds the site
// would mark a full clone as shallow.
export async function releasedArtifacts(repository: string): Promise<ServerDocsArtifact[]> {
  await using directory = await mkdtempDisposable(path.join(os.tmpdir(), 'shumoku-server-docs-'))
  await promisify(execFile)('git', [
    'clone',
    '--quiet',
    '--depth=1',
    '--single-branch',
    `--branch=${RELEASES_BRANCH}`,
    '--',
    repository,
    directory.path,
  ])

  const files = (await readdir(directory.path)).filter((file) => file.endsWith('.json'))
  if (files.length === 0) throw new Error(`${RELEASES_BRANCH}: no Server docs version is stored`)

  return await Promise.all(
    files.map(async (file) => {
      const artifact = await artifactFromFile(path.join(directory.path, file))
      assertReleaseMatchesFile(artifact.release, file)

      return artifact
    }),
  )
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
  return Result.unwrap(
    ServerDocsArtifact.fromRaw(JSON.parse(await readFile(filePath, 'utf8')), filePath),
  )
}

function assertReleaseMatchesFile(release: ServerDocsRelease, file: string): void {
  const version = path.basename(file, '.json')
  const channel = versionParts(version)[3] === null ? 'stable' : 'beta'
  if (
    release.version !== version ||
    release.tag !== `server-v${version}` ||
    release.channel !== channel
  ) {
    throw new Error(`${RELEASES_BRANCH}: release metadata does not match ${file}`)
  }
}

if (process.argv[1] === import.meta.filename) {
  const argumentsList = process.argv.slice(2)
  const releases = process.env['SHUMOKU_DOCS_SERVER_RELEASES']
  const artifacts =
    releases === 'github'
      ? await releasedArtifacts(
          process.env['SHUMOKU_DOCS_RELEASES_REPOSITORY'] ?? RELEASES_REPOSITORY,
        )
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
