import { Result } from '@praha/byethrow'
import { error } from '@sveltejs/kit'
import { ServerVersionsModel } from '#lib/domain/server-docs.ts'
import { ServerVersion } from '#lib/domain/server-version.ts'
import { Lang } from '#lib/domain/site.ts'
import { serverVersions } from '#lib/server/content.ts'
import { DocsServerMeta } from '#lib/server/server-meta.ts'

/** One entry per Server version and language. */
export const versionEntries = () =>
  serverVersions.versions.flatMap((artifact) =>
    Lang.all().map((lang) => ({ lang, version: artifact.release.version })),
  )

/** The Server docs artifact a route's version names, with its layout context. */
export function serverArtifact(version: string) {
  const sealed = ServerVersion.seal(version)
  if (Result.isFailure(sealed)) error(404)

  const artifact = ServerVersionsModel.find(serverVersions, sealed.value)
  if (!artifact) error(404)

  return {
    artifact,
    server: Result.unwrap(DocsServerMeta.fromArtifact(artifact)),
  }
}
