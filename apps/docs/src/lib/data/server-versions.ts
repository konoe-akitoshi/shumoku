import { execFile } from 'node:child_process'
import { mkdtempDisposable, readdir } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { Result } from '@praha/byethrow'
import { ErrorFactory } from '@praha/error-factory'
import { flow, pipe } from '@shumoku/utils'
import * as v from 'valibot'
import { Val } from 'valof'
import { type ModelLoadError, ModelReadError, readJsonFile, sha256 } from '#lib/data/files.ts'
import { ArtifactIntegrity, ServerDocsRelease } from '#lib/domain/server-docs.ts'
import {
  type InvalidProductVersionError,
  ProductVersion,
  ServerVersion,
} from '#lib/domain/server-version.ts'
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

export class ReleaseCloneError extends ErrorFactory({
  name: 'ReleaseCloneError',
  message: ({ repository }) => `Failed to clone the ${RELEASES_BRANCH} branch of ${repository}`,
  fields: ErrorFactory.fields<{ repository: string }>(),
}) {}

export class ReleaseStorageError extends ErrorFactory({
  name: 'ReleaseStorageError',
  message: ({ details }) => `${RELEASES_BRANCH}: ${details}`,
  fields: ErrorFactory.fields<{ details: string }>(),
}) {}

export class DuplicateServerVersionError extends ErrorFactory({
  name: 'DuplicateServerVersionError',
  message: ({ version }) => `Duplicate Server docs version ${version}`,
  fields: ErrorFactory.fields<{ version: string }>(),
}) {}

export type ArtifactReadError = ModelLoadError | ArtifactDigestMismatchError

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

export function readArtifact(
  filePath: string,
): Result.ResultAsync<VerifiedArtifact, ArtifactReadError> {
  return flow(
    readJsonFile(filePath),
    Result.andThen((raw) => VerifiedArtifact.fromRaw(raw, filePath)),
  )
}

/** The {@link FIXTURE_VERSIONS} made from `source`, each linking to its own tag. */
export function fixtureArtifacts(
  source: VerifiedArtifact,
): Result.Result<
  VerifiedArtifact[],
  SchemaParseError | ArtifactDigestMismatchError | InvalidProductVersionError
> {
  return Result.sequence(FIXTURE_VERSIONS, (value) =>
    pipe(
      ProductVersion.seal(value),
      Result.andThen((version) => fixtureArtifact(source, version)),
    ),
  )
}

/**
 * Every version stored on the `server-docs` branch of `repository`. Clones into a temporary
 * directory, because a shallow fetch into the checkout that builds the site would mark a full clone
 * as shallow.
 */
export async function releasedArtifacts(
  repository: string,
): Result.ResultAsync<
  VerifiedArtifact[],
  ReleaseCloneError | ReleaseStorageError | ArtifactReadError
> {
  const directory = await Result.try({
    try: () => mkdtempDisposable(path.join(os.tmpdir(), 'shumoku-server-docs-')),
    catch: (cause) => new ReleaseCloneError({ repository, cause }),
  })
  if (Result.isFailure(directory)) return directory
  await using checkout = directory.value

  const cloned = await Result.try({
    try: () =>
      promisify(execFile)('git', [
        'clone',
        '--quiet',
        '--depth=1',
        '--single-branch',
        `--branch=${RELEASES_BRANCH}`,
        '--',
        repository,
        checkout.path,
      ]),
    catch: (cause) => new ReleaseCloneError({ repository, cause }),
  })
  if (Result.isFailure(cloned)) return cloned

  const entries = await Result.try({
    try: () => readdir(checkout.path),
    catch: (cause) => new ModelReadError({ filePath: checkout.path, cause }),
  })
  if (Result.isFailure(entries)) return entries

  const files = entries.value.filter((file) => file.endsWith('.json'))
  if (files.length === 0) {
    return Result.fail(new ReleaseStorageError({ details: 'no Server docs version is stored' }))
  }

  return Result.sequence(files, (file) =>
    flow(
      readArtifact(path.join(checkout.path, file)),
      Result.andThrough((artifact) => releaseMatchesFile(artifact.release, file)),
    ),
  )
}

/** The JSON of `.generated/server-versions.json`: the artifacts, newest first, and their aliases. */
export function createVersionsModel(artifacts: readonly VerifiedArtifact[]) {
  const duplicate = artifacts.find(
    (artifact, index) =>
      artifacts.findIndex(({ release }) => release.version === artifact.release.version) !== index,
  )
  if (duplicate) {
    return Result.fail(new DuplicateServerVersionError({ version: duplicate.release.version }))
  }

  const versions = [...artifacts].sort((left, right) =>
    ServerVersion.compare(right.release.version, left.release.version),
  )
  const aliasOf = (channel: 'stable' | 'beta' | 'development') =>
    versions.find((artifact) => artifact.release.channel === channel)?.release.version
  const latest = aliasOf('stable')
  const beta = aliasOf('beta')
  const next = aliasOf('development')

  return Result.succeed({
    schemaVersion: 1,
    aliases: {
      ...(latest ? { latest } : {}),
      ...(beta ? { beta } : {}),
      ...(next ? { next } : {}),
    },
    versions: versions.map((artifact) => VerifiedArtifact.toRecord(artifact)),
  })
}

function fixtureArtifact(
  source: VerifiedArtifact,
  version: ProductVersion,
): Result.Result<VerifiedArtifact, SchemaParseError | ArtifactDigestMismatchError> {
  const tag = ProductVersion.tag(version)
  const content = pipe(
    JSON.stringify(artifactContent(VerifiedArtifact.toRecord(source)))
      .replaceAll('/server/next', `/server/${version}`)
      .replaceAll('/blob/main/', `/blob/${tag}/`),
    (json) => JSON.parse(json) as Record<string, unknown>,
    (raw) => ({
      ...raw,
      release: {
        ...source.release,
        version,
        productVersion: version,
        channel: ProductVersion.channel(version),
        tag,
      },
    }),
  )

  return VerifiedArtifact.fromRaw(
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
}

function artifactContent(value: Record<string, unknown>): Record<string, unknown> {
  const { integrity: _integrity, ...content } = value

  return content
}

function releaseMatchesFile(
  release: ServerDocsRelease,
  file: string,
): Result.Result<void, ReleaseStorageError> {
  const version = ProductVersion.seal(path.basename(file, '.json'))
  if (
    Result.isFailure(version) ||
    String(release.version) !== version.value ||
    release.tag !== ProductVersion.tag(version.value) ||
    release.channel !== ProductVersion.channel(version.value)
  ) {
    return Result.fail(
      new ReleaseStorageError({ details: `release metadata does not match ${file}` }),
    )
  }

  return Result.succeed()
}
