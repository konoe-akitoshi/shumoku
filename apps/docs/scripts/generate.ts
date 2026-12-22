import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { Result } from '@praha/byethrow'
import { flow, pipe } from '@shumoku/utils'
import { buildServerArtifact } from '#lib/data/server-artifact.ts'
import { buildServerGuideIndex } from '#lib/data/server-guides.ts'
import {
  createVersionsModel,
  fixtureArtifacts,
  readArtifact,
  releasedArtifacts,
} from '#lib/data/server-versions.ts'
import { REPOSITORY_URL } from '#lib/domain/site.ts'

// Writes `.generated/`: the Server guide index, the working tree's Server artifact and the Server
// versions to build.
//
// - SHUMOKU_DOCS_RELEASE=true: the artifact documents the Server release at SHUMOKU_DOCS_COMMIT;
//   SHUMOKU_DOCS_CHANNEL and SHUMOKU_DOCS_TAG, when set, must match it
// - SHUMOKU_DOCS_SERVER_RELEASES=github: builds the versions on the `server-docs` branch of
//   SHUMOKU_DOCS_RELEASES_REPOSITORY (default: this repository on GitHub)
// - SHUMOKU_DOCS_SERVER_RELEASES=fixtures: builds fixture versions beside the working tree's
// - otherwise: builds the working tree's artifact alone

const REPOSITORY_ROOT = path.resolve(import.meta.dirname, '../../..')
const GUIDE_INDEX_FILE = 'apps/docs/.generated/server-guide-index.json'
const ARTIFACT_FILE = 'apps/docs/.generated/server-artifact.json'
const VERSIONS_FILE = 'apps/docs/.generated/server-versions.json'
const RELEASES_REPOSITORY = `${REPOSITORY_URL}.git`

await main()

async function main() {
  const guideIndex = Result.unwrap(await buildServerGuideIndex(REPOSITORY_ROOT))
  await writeJson(GUIDE_INDEX_FILE, guideIndex)
  console.log(
    `[docs] generated ${GUIDE_INDEX_FILE} (${guideIndex.guides.length} localized Server guides)`,
  )

  const artifact = Result.unwrap(
    await buildServerArtifact(REPOSITORY_ROOT, {
      release: process.env['SHUMOKU_DOCS_RELEASE'] === 'true',
      channel: process.env['SHUMOKU_DOCS_CHANNEL'],
      tag: process.env['SHUMOKU_DOCS_TAG'],
      guideIndexFile: GUIDE_INDEX_FILE,
    }),
  )
  await writeJson(ARTIFACT_FILE, artifact)
  console.log(
    `[docs] generated ${ARTIFACT_FILE} (${artifact.release.version}, ${artifact.guides.length} localized Server guides)`,
  )

  const artifacts = Result.unwrap(await versionsToBuild())
  await writeJson(VERSIONS_FILE, Result.unwrap(createVersionsModel(artifacts)))
  console.log(
    `[docs] generated ${VERSIONS_FILE} (${artifacts.map(({ release }) => release.version).join(', ')})`,
  )
}

function versionsToBuild() {
  const releases = process.env['SHUMOKU_DOCS_SERVER_RELEASES']
  if (releases === 'github') {
    return releasedArtifacts(process.env['SHUMOKU_DOCS_RELEASES_REPOSITORY'] ?? RELEASES_REPOSITORY)
  }

  return flow(
    readArtifact(path.join(REPOSITORY_ROOT, ARTIFACT_FILE)),
    Result.andThen((current) =>
      releases === 'fixtures'
        ? pipe(
            fixtureArtifacts(current),
            Result.map((fixtures) => [...fixtures, current]),
          )
        : Result.succeed([current]),
    ),
  )
}

async function writeJson(file: string, value: unknown): Promise<void> {
  const filePath = path.join(REPOSITORY_ROOT, file)
  await mkdir(path.dirname(filePath), { recursive: true })
  await writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`)
}
