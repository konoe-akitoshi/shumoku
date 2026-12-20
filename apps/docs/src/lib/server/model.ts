import path from 'node:path'
import * as model from '#lib/docs-model.js'
import { documentationSourceCommit, loadRepositoryPages } from '#lib/repository-sources.js'

/** Build-scoped cache for generated documentation models and repository documents. */
export class DocsModelStore {
  #repoRoot: string
  #repositoryDocs: Promise<model.RepositoryDocsModel> | undefined
  #serverVersions: Promise<model.ServerVersionsModel> | undefined
  #coreReference: Promise<model.PackageReferenceModel> | undefined
  #cliReference: Promise<model.CliReferenceModel> | undefined
  #yamlReference: Promise<model.YamlReferenceModel> | undefined

  constructor(repoRoot: string = path.resolve('../..')) {
    this.#repoRoot = repoRoot
  }

  /** The repository documents, with the commit they link to. Vite runs from `apps/docs`. */
  loadRepositoryDocs(): Promise<model.RepositoryDocsModel> {
    this.#repositoryDocs ??= loadRepositoryPages(this.#repoRoot).then((pages) =>
      model.RepositoryDocsModel.seal({
        sourceCommit: documentationSourceCommit() ?? 'main',
        pages,
      }),
    )

    return this.#repositoryDocs
  }

  loadServerVersions(): Promise<model.ServerVersionsModel> {
    this.#serverVersions ??= model.loadServerVersions()

    return this.#serverVersions
  }

  loadCoreReference(): Promise<model.PackageReferenceModel> {
    this.#coreReference ??= model.loadCoreReference()

    return this.#coreReference
  }

  loadCliReference(): Promise<model.CliReferenceModel> {
    this.#cliReference ??= model.loadCliReference()

    return this.#cliReference
  }

  loadYamlReference(): Promise<model.YamlReferenceModel> {
    this.#yamlReference ??= model.loadYamlReference()

    return this.#yamlReference
  }
}
