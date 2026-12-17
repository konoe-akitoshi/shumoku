import path from 'node:path'
import { getCollection } from 'astro:content'
import type { RepositoryDocsModel, RepositoryPage } from './docs-model'
import { repositorySourceCommit } from './repository-sources'

// Astro runs from apps/docs, as `docs-model.ts` assumes.
const repositoryRoot = path.resolve('../..')

let model: Promise<RepositoryDocsModel> | undefined

async function readModel(): Promise<RepositoryDocsModel> {
  const entries = await getCollection('documents')
  const pages = entries
    .map(({ data }) => data as RepositoryPage)
    .sort((left, right) => left.id.localeCompare(right.id))
  return { sourceCommit: repositorySourceCommit(repositoryRoot), pages }
}

/** The repository documents in the `documents` collection, with the commit they link to. */
export function loadRepositoryDocs(): Promise<RepositoryDocsModel> {
  model ??= readModel()
  return model
}
