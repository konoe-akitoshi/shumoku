import { error } from '@sveltejs/kit'
import { versionContext } from '#lib/features/versioning/server-version.js'
import { langs } from '#lib/server/docs.js'
import { docsModels } from '#lib/server/instances.js'
import { unwrapResult } from '#lib/server/unwrap-result.js'

/** One entry per Server version and language. */
export const versionEntries = async () =>
  unwrapResult(await docsModels.loadServerVersions()).versions.flatMap((artifact) =>
    langs.map((lang) => ({ lang, version: artifact.release.version })),
  )

/** The Server docs artifact a route's version names, with its layout context. */
export async function serverArtifact(version: string) {
  const model = unwrapResult(await docsModels.loadServerVersions())
  const artifact = model.versions.find(({ release }) => release.version === version)
  if (!artifact) error(404)

  return { model, artifact, server: unwrapResult(versionContext(artifact, model)) }
}
