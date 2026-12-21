import { error } from '@sveltejs/kit'
import { ServerVersionsModel } from '#lib/domain/model.js'
import { versionContext } from '#lib/features/versioning/server-version.js'
import { serverVersions } from '#lib/server/content.js'
import { langs } from '#lib/server/docs.js'
import { unwrapResult } from '#lib/server/unwrap-result.js'

/** One entry per Server version and language. */
export const versionEntries = () =>
  serverVersions.versions.flatMap((artifact) =>
    langs.map((lang) => ({ lang, version: artifact.release.version })),
  )

/** The Server docs artifact a route's version names, with its layout context. */
export function serverArtifact(version: string) {
  const artifact = ServerVersionsModel.find(serverVersions, version)
  if (!artifact) error(404)

  return { artifact, server: unwrapResult(versionContext(artifact, serverVersions)) }
}
