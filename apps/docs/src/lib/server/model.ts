import path from 'node:path'
import { Result } from '@praha/byethrow'
import { flow } from '@shumoku/utils'
import * as model from '#lib/docs-model.js'
import {
  documentationSourceCommit,
  loadRepositoryPages,
  type RepositorySourceError,
} from '#lib/repository-sources.js'

/** Build-scoped cache for generated documentation models and repository documents. */
export class DocsModelStore {
  #repoRoot: string
  #repositoryDocs: Result.ResultAsync<model.RepositoryDocsModel, RepositorySourceError> | undefined
  #serverVersions: Result.ResultAsync<model.ServerVersionsModel, model.ModelLoadError> | undefined
  #coreReference: Result.ResultAsync<model.PackageReferenceModel, model.ModelLoadError> | undefined
  #cliReference: Result.ResultAsync<model.CliReferenceModel, model.ModelLoadError> | undefined
  #yamlReference: Result.ResultAsync<model.YamlReferenceModel, model.ModelLoadError> | undefined

  constructor(repoRoot: string = path.resolve('../..')) {
    this.#repoRoot = repoRoot
  }

  /** The repository documents, with the commit they link to. Vite runs from `apps/docs`. */
  loadRepositoryDocs(): Result.ResultAsync<model.RepositoryDocsModel, RepositorySourceError> {
    this.#repositoryDocs ??= flow(
      loadRepositoryPages(this.#repoRoot),
      Result.map((pages) =>
        model.RepositoryDocsModel.seal({
          sourceCommit: documentationSourceCommit() ?? 'main',
          pages,
        }),
      ),
    )

    return this.#repositoryDocs
  }

  loadServerVersions(): Result.ResultAsync<model.ServerVersionsModel, model.ModelLoadError> {
    this.#serverVersions ??= model.loadServerVersions()

    return this.#serverVersions
  }

  loadCoreReference(): Result.ResultAsync<model.PackageReferenceModel, model.ModelLoadError> {
    this.#coreReference ??= model.loadCoreReference()

    return this.#coreReference
  }

  loadCliReference(): Result.ResultAsync<model.CliReferenceModel, model.ModelLoadError> {
    this.#cliReference ??= model.loadCliReference()

    return this.#cliReference
  }

  loadYamlReference(): Result.ResultAsync<model.YamlReferenceModel, model.ModelLoadError> {
    this.#yamlReference ??= model.loadYamlReference()

    return this.#yamlReference
  }
}
