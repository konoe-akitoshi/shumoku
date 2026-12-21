import { error } from '@sveltejs/kit'
import { versionContext } from '#lib/features/versioning/server-version.js'
import { langs } from '#lib/server/docs.js'
import { docsRuntime, unwrapResult } from '#lib/server/runtime.js'

/** One entry per Server version and language. */
export const versionEntries = async () =>
  unwrapResult(await docsRuntime.models.loadServerVersions()).versions.flatMap((artifact) =>
    langs.map((lang) => ({ lang, version: artifact.release.version })),
  )

/** The Server docs artifact a route's version names, with its layout context. */
export async function serverArtifact(version: string) {
  const model = unwrapResult(await docsRuntime.models.loadServerVersions())
  const artifact = model.versions.find(({ release }) => release.version === version)
  if (!artifact) error(404)

  return { model, artifact, server: unwrapResult(versionContext(artifact, model)) }
}
