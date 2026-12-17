import { getCollection } from 'astro:content'
import type { RepositoryDocsModel, RepositoryPage } from './docs-model'
import { documentationSourceCommit } from './repository-sources'

let model: Promise<RepositoryDocsModel> | undefined

async function readModel(): Promise<RepositoryDocsModel> {
  const entries = await getCollection('documents')
  const pages = entries
    .map(({ data }) => data as RepositoryPage)
    .sort((left, right) => left.id.localeCompare(right.id))
  return { sourceCommit: documentationSourceCommit() ?? 'main', pages }
}

/** The repository documents in the `documents` collection, with the commit they link to. */
export function loadRepositoryDocs(): Promise<RepositoryDocsModel> {
  model ??= readModel()
  return model
}
