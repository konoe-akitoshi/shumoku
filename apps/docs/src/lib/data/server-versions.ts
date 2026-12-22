import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempDisposable, readdir, readFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { Result } from '@praha/byethrow'
import { ErrorFactory } from '@praha/error-factory'
import { pipe } from '@shumoku/utils'
import * as v from 'valibot'
import { Val } from 'valof'
import { ArtifactIntegrity, ServerDocsRelease } from '#lib/domain/server-docs.ts'
import { ServerVersion } from '#lib/domain/server-version.ts'
import { parseWithContext, type SchemaParseError, schemaFrom } from '#lib/shared/valibot.ts'

const RELEASES_BRANCH = 'server-docs'

/**
 * The versions that `SHUMOKU_DOCS_SERVER_RELEASES=fixtures` builds beside next: an archived stable,
 * the latest stable and a beta, made from the current artifact without network access.
 */
export const FIXTURE_VERSIONS = ['0.0.1', '0.0.2', '0.0.3-beta.1']

export class ArtifactDigestMismatchError extends ErrorFactory({
  name: 'ArtifactDigestMismatchError',
  message: ({ context }) => `${context}: content digest mismatch`,
  fields: ErrorFactory.fields<{ context: string }>(),
}) {}

const VerifiedArtifactSchema = v.looseObject({
  schemaVersion: v.literal(2),
  product: v.literal('server'),
  release: schemaFrom(ServerDocsRelease.seal),
  integrity: schemaFrom(ArtifactIntegrity.seal),
})

/**
 * A Server docs artifact as its JSON, whose content matches its `contentDigest`. Unlike
 * `ServerDocsArtifact`, it keeps the keys it does not know and their order, which the digest covers.
 */
export type VerifiedArtifact = Val<
  'VerifiedArtifact',
  {
    schemaVersion: 2
    product: 'server'
    release: ServerDocsRelease
    integrity: ArtifactIntegrity
    contentJson: string
  }
>
export const VerifiedArtifact = Val.companion<VerifiedArtifact>()
  .implSeal((artifact, seal): Result.Result<VerifiedArtifact, ArtifactDigestMismatchError> => {
    if (sha256(artifact.contentJson) !== artifact.integrity.contentDigest) {
      return Result.fail(
        new ArtifactDigestMismatchError({ context: `Server ${artifact.release.version}` }),
      )
    }

    return Result.succeed(seal(artifact))
  })
  .impl(() => ({
    toRecord: (artifact): Record<string, unknown> => ({
      ...(JSON.parse(artifact.contentJson) as Record<string, unknown>),
      integrity: artifact.integrity,
    }),
  }))
  .implAssoc(({ seal }) => ({
    fromRaw: (
      value: unknown,
      context: string,
    ): Result.Result<VerifiedArtifact, SchemaParseError | ArtifactDigestMismatchError> => {
      const parsed = parseWithContext(VerifiedArtifactSchema, value, context)
      if (Result.isFailure(parsed)) return parsed

      return pipe(
        seal({
          schemaVersion: 2,
          product: 'server',
          release: parsed.value.release,
          integrity: parsed.value.integrity,
          // Keeps the key order of `value`, which the digest was computed over.
          contentJson: JSON.stringify(artifactContent(value as Record<string, unknown>)),
        }),
        Result.mapError(() => new ArtifactDigestMismatchError({ context })),
      )
    },
  }))
  .build()

export async function readArtifact(filePath: string): Promise<VerifiedArtifact> {
  return Result.unwrap(
    VerifiedArtifact.fromRaw(JSON.parse(await readFile(filePath, 'utf8')), filePath),
  )
}

/** The {@link FIXTURE_VERSIONS} made from `source`, each linking to its own tag. */
export function fixtureArtifacts(source: VerifiedArtifact): VerifiedArtifact[] {
  return FIXTURE_VERSIONS.map((version) => {
    const content = pipe(
      JSON.stringify(artifactContent(VerifiedArtifact.toRecord(source)))
        .replaceAll('/server/next', `/server/${version}`)
        .replaceAll('/blob/main/', `/blob/server-v${version}/`),
      (json) => JSON.parse(json) as Record<string, unknown>,
      (raw) => ({
        ...raw,
        release: {
          ...source.release,
          version,
          productVersion: version,
          channel: version.includes('-beta.') ? 'beta' : 'stable',
          tag: `server-v${version}`,
        },
      }),
    )

    return Result.unwrap(
      VerifiedArtifact.fromRaw(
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

/**
 * Every version stored on the `server-docs` branch of `repository`. Clones into a temporary
 * directory, because a shallow fetch into the checkout that builds the site would mark a full clone
 * as shallow.
 */
export async function releasedArtifacts(repository: string): Promise<VerifiedArtifact[]> {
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
      const artifact = await readArtifact(path.join(directory.path, file))
      assertReleaseMatchesFile(artifact.release, file)

      return artifact
    }),
  )
}

/** The JSON of `.generated/server-versions.json`: the artifacts, newest first, and their aliases. */
export function createVersionsModel(artifacts: VerifiedArtifact[]) {
  const byVersion = new Map<string, VerifiedArtifact>()
  for (const artifact of artifacts) {
    if (byVersion.has(artifact.release.version)) {
      throw new Error(`Duplicate Server docs version ${artifact.release.version}`)
    }
    byVersion.set(artifact.release.version, artifact)
  }
  const versions = [...byVersion.values()].sort((left, right) =>
    ServerVersion.compare(right.release.version, left.release.version),
  )
  const aliasOf = (channel: 'stable' | 'beta' | 'development') =>
    versions.find((artifact) => artifact.release.channel === channel)?.release.version
  const latest = aliasOf('stable')
  const beta = aliasOf('beta')
  const next = aliasOf('development')

  return {
    schemaVersion: 1,
    aliases: {
      ...(latest ? { latest } : {}),
      ...(beta ? { beta } : {}),
      ...(next ? { next } : {}),
    },
    versions: versions.map((artifact) => VerifiedArtifact.toRecord(artifact)),
  }
}

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex')
}

function artifactContent(value: Record<string, unknown>): Record<string, unknown> {
  const { integrity: _integrity, ...content } = value

  return content
}

function assertReleaseMatchesFile(release: ServerDocsRelease, file: string): void {
  const version = path.basename(file, '.json')
  const channel = version.includes('-beta.') ? 'beta' : 'stable'
  if (
    release.version !== version ||
    release.tag !== `server-v${version}` ||
    release.channel !== channel
  ) {
    throw new Error(`${RELEASES_BRANCH}: release metadata does not match ${file}`)
  }
}
