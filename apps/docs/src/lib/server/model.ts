import path from 'node:path'
import { Result } from '@praha/byethrow'
import { flow } from '@shumoku/utils'
import * as loaders from '#lib/data/loaders.js'
import { loadCliReference } from '#lib/data/references/cli.js'
import { loadCoreReference, type CoreReferenceError } from '#lib/data/references/core.js'
import { loadYamlReference, type YamlReferenceError } from '#lib/data/references/yaml.js'
import {
  documentationSourceCommit,
  loadRepositoryPages,
  type RepositorySourceError,
} from '#lib/data/repository-sources.js'
import * as model from '#lib/domain/model.js'

/** Why a reference described from the repository's code could not be built. */
export type ReferenceBuildError = CoreReferenceError | YamlReferenceError | loaders.ModelLoadError

/** Build-scoped cache for generated documentation models and repository documents. */
export class DocsModelStore {
  #repoRoot: string
  #repositoryDocs: Result.ResultAsync<model.RepositoryDocsModel, RepositorySourceError> | undefined
  #serverVersions: Result.ResultAsync<model.ServerVersionsModel, loaders.ModelLoadError> | undefined
  #coreReference: Result.ResultAsync<model.PackageReferenceModel, ReferenceBuildError> | undefined
  #cliReference: Result.ResultAsync<model.CliReferenceModel, ReferenceBuildError> | undefined
  #yamlReference: Result.ResultAsync<model.YamlReferenceModel, ReferenceBuildError> | undefined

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

  loadCoreReference(): Result.ResultAsync<model.PackageReferenceModel, ReferenceBuildError> {
    this.#coreReference ??= loadCoreReference(this.#repoRoot)

    return this.#coreReference
  }

  loadCliReference(): Result.ResultAsync<model.CliReferenceModel, ReferenceBuildError> {
    this.#cliReference ??= loadCliReference(this.#repoRoot)

    return this.#cliReference
  }

  loadYamlReference(): Result.ResultAsync<model.YamlReferenceModel, ReferenceBuildError> {
    this.#yamlReference ??= loadYamlReference(this.#repoRoot)

    return this.#yamlReference
  }
}
