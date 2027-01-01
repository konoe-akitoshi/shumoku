import { execFile } from 'node:child_process'
import { mkdtempDisposable, readdir } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { flow, pipe } from '@shumoku/utils'
import { type } from 'arktype'
import { Val } from 'valof'
import { readJsonFile, sha256 } from '#lib/data/files.ts'
import {
  ArtifactIntegrity,
  ArtifactIntegritySchema,
  ServerDocsRelease,
  ServerDocsReleaseSchema,
} from '#lib/domain/server-docs.ts'
import { ProductVersion, ServerVersion } from '#lib/domain/server-version.ts'
import { parse, valSchema } from '#lib/shared/schema.ts'

const RELEASES_BRANCH = 'server-docs'

/**
 * The versions that `SHUMOKU_DOCS_SERVER_RELEASES=fixtures` builds beside next: an archived stable,
 * the latest stable and a beta, made from the current artifact without network access.
 */
export const FIXTURE_VERSIONS = ['0.0.1', '0.0.2', '0.0.3-beta.1']

const VerifiedArtifactSchema = type({
  schemaVersion: '2',
  product: "'server'",
  release: valSchema(ServerDocsReleaseSchema, ServerDocsRelease),
  integrity: valSchema(ArtifactIntegritySchema, ArtifactIntegrity),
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
  .implSeal((artifact, sealed): VerifiedArtifact => {
    if (sha256(artifact.contentJson) !== artifact.integrity.contentDigest) {
      throw new Error(`${artifact.release.version}: content digest mismatch`)
    }

    return sealed()
  })
  .impl(() => ({
    toRecord: (artifact): Record<string, unknown> => ({
      ...(JSON.parse(artifact.contentJson) as Record<string, unknown>),
      integrity: artifact.integrity,
    }),
  }))
  .implAssoc(({ seal }) => ({
    fromRaw: (value: unknown, context: string | undefined): VerifiedArtifact => {
      const { release, integrity } = parse(VerifiedArtifactSchema, value, context)

      return seal({
        schemaVersion: 2,
        product: 'server',
        release,
        integrity,
        // Keeps the key order of `value`, which the digest was computed over.
        contentJson: JSON.stringify(artifactContent(value as Record<string, unknown>)),
      })
    },
  }))
  .build()

export function readArtifact(filePath: string): Promise<VerifiedArtifact> {
  return flow(readJsonFile(filePath), (raw) => VerifiedArtifact.fromRaw(raw, filePath))
}

/** The {@link FIXTURE_VERSIONS} made from `source`, each linking to its own tag. */
export function fixtureArtifacts(source: VerifiedArtifact): VerifiedArtifact[] {
  return FIXTURE_VERSIONS.map((version) => fixtureArtifact(source, ProductVersion.seal(version)))
}

/**
 * Every version stored on the `server-docs` branch of `repository`. Clones into a temporary
 * directory, because a shallow fetch into the checkout that builds the site would mark a full clone
 * as shallow.
 */
export async function releasedArtifacts(repository: string): Promise<VerifiedArtifact[]> {
  await using checkout = await mkdtempDisposable(path.join(os.tmpdir(), 'shumoku-server-docs-'))
  await promisify(execFile)('git', [
    'clone',
    '--quiet',
    '--depth=1',
    '--single-branch',
    `--branch=${RELEASES_BRANCH}`,
    '--',
    repository,
    checkout.path,
  ])

  const files = (await readdir(checkout.path)).filter((file) => file.endsWith('.json'))
  if (files.length === 0) throw new Error(`${RELEASES_BRANCH}: no Server docs version is stored`)

  // Awaited here, before the checkout is removed.
  return await Promise.all(
    files.map(async (file) => {
      const artifact = await readArtifact(path.join(checkout.path, file))
      if (!releaseMatchesFile(artifact.release, file)) {
        throw new Error(`${RELEASES_BRANCH}: release metadata does not match ${file}`)
      }

      return artifact
    }),
  )
}

/** The JSON of `.generated/server-versions.json`: the artifacts, newest first, and their aliases. */
export function createVersionsModel(artifacts: readonly VerifiedArtifact[]) {
  const duplicate = artifacts.find(
    (artifact, index) =>
      artifacts.findIndex(({ release }) => release.version === artifact.release.version) !== index,
  )
  if (duplicate) {
    throw new Error(`Duplicate Server docs version ${duplicate.release.version}`)
  }

  const versions = [...artifacts].sort((left, right) =>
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

function fixtureArtifact(source: VerifiedArtifact, version: ProductVersion): VerifiedArtifact {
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
    undefined,
  )
}

function artifactContent(value: Record<string, unknown>): Record<string, unknown> {
  const { integrity: _integrity, ...content } = value

  return content
}

function releaseMatchesFile({ version, tag, channel }: ServerDocsRelease, file: string): boolean {
  if (ServerVersion.isNext(version) || file !== `${version}.json`) return false

  const productVersion = ProductVersion.seal(version)

  return (
    tag === ProductVersion.tag(productVersion) && channel === ProductVersion.channel(productVersion)
  )
}
