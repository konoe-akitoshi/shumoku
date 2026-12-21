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
import { buildCliReference } from '#lib/features/reference/cli/build-cli.js'
import {
  buildCoreReference,
  type CoreReferenceError,
} from '#lib/features/reference/core/build-core.js'
import {
  buildYamlReference,
  type YamlReferenceError,
} from '#lib/features/reference/yaml/build-yaml.js'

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
    this.#coreReference ??= buildCoreReference(this.#repoRoot)

    return this.#coreReference
  }

  loadCliReference(): Result.ResultAsync<model.CliReferenceModel, ReferenceBuildError> {
    this.#cliReference ??= buildCliReference(this.#repoRoot)

    return this.#cliReference
  }

  loadYamlReference(): Result.ResultAsync<model.YamlReferenceModel, ReferenceBuildError> {
    this.#yamlReference ??= buildYamlReference(this.#repoRoot)

    return this.#yamlReference
  }
}
