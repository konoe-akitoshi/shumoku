import path from 'node:path'
import * as model from '#lib/docs-model.js'
import { documentationSourceCommit, loadRepositoryPages } from '#lib/repository-sources.js'

// The generated models do not change during a build: read each once, not once per page.
const once = <T>(load: () => Promise<T>) => {
  let value: Promise<T> | undefined
  return () => (value ??= load())
}

/** The repository documents, with the commit they link to. Vite runs from `apps/docs`. */
export const loadRepositoryDocs = once(async (): Promise<model.RepositoryDocsModel> =>
  model.RepositoryDocsModel.seal({
    sourceCommit: documentationSourceCommit() ?? 'main',
    pages: await loadRepositoryPages(path.resolve('../..')),
  }),
)
export const loadServerVersions = once(model.loadServerVersions)
export const loadCoreReference = once(model.loadCoreReference)
export const loadCliReference = once(model.loadCliReference)
export const loadYamlReference = once(model.loadYamlReference)
