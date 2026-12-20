import path from 'node:path'
import { Result } from '@praha/byethrow'
import { flow } from '@shumoku/utils'
import * as loaders from '#lib/data/loaders.js'
import {
  documentationSourceCommit,
  loadRepositoryPages,
  type RepositorySourceError,
} from '#lib/data/repository-sources.js'
import * as model from '#lib/domain/model.js'

/** Build-scoped cache for generated documentation models and repository documents. */
export class DocsModelStore {
  #repoRoot: string
  #repositoryDocs: Result.ResultAsync<model.RepositoryDocsModel, RepositorySourceError> | undefined
  #serverVersions: Result.ResultAsync<model.ServerVersionsModel, loaders.ModelLoadError> | undefined
  #coreReference:
    | Result.ResultAsync<model.PackageReferenceModel, loaders.ModelLoadError>
    | undefined
  #cliReference: Result.ResultAsync<model.CliReferenceModel, loaders.ModelLoadError> | undefined
  #yamlReference: Result.ResultAsync<model.YamlReferenceModel, loaders.ModelLoadError> | undefined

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

  loadServerVersions(): Result.ResultAsync<model.ServerVersionsModel, loaders.ModelLoadError> {
    this.#serverVersions ??= loaders.loadServerVersions()

    return this.#serverVersions
  }

  loadCoreReference(): Result.ResultAsync<model.PackageReferenceModel, loaders.ModelLoadError> {
    this.#coreReference ??= loaders.loadCoreReference()

    return this.#coreReference
  }

  loadCliReference(): Result.ResultAsync<model.CliReferenceModel, loaders.ModelLoadError> {
    this.#cliReference ??= loaders.loadCliReference()

    return this.#cliReference
  }

  loadYamlReference(): Result.ResultAsync<model.YamlReferenceModel, loaders.ModelLoadError> {
    this.#yamlReference ??= loaders.loadYamlReference()

    return this.#yamlReference
  }
}
