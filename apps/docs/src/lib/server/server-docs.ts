import { Result } from '@praha/byethrow'
import { error } from '@sveltejs/kit'
import { ServerVersionsModel } from '#lib/domain/server-docs.ts'
import { ServerVersion } from '#lib/domain/server-version.ts'
import { ServerVersionContext } from '#lib/features/versioning/server-version.ts'
import { serverVersions } from '#lib/server/content.ts'
import { langs } from '#lib/server/docs.ts'

/** One entry per Server version and language. */
export const versionEntries = () =>
  serverVersions.versions.flatMap((artifact) =>
    langs.map((lang) => ({ lang, version: artifact.release.version })),
  )

/** The Server docs artifact a route's version names, with its layout context. */
export function serverArtifact(version: string) {
  const sealed = ServerVersion.seal(version)
  if (Result.isFailure(sealed)) error(404)

  const artifact = ServerVersionsModel.find(serverVersions, sealed.value)
  if (!artifact) error(404)

  return {
    artifact,
    server: Result.unwrap(ServerVersionContext.fromArtifact(artifact, serverVersions)),
  }
}
