import path from 'node:path'
import { defineCollection } from 'astro:content'
import { loadRepositoryPages } from './lib/repository-sources'

// Astro runs from apps/docs, as `docs-model.ts` assumes.
const repositoryRoot = path.resolve('../..')

// The documents without Server versions: the Markdown under `content/` and the files
// `docs.manifest.json` lists. Server pages render from the Server artifact instead.
const documents = defineCollection({
  loader: async () => loadRepositoryPages(repositoryRoot),
})

export const collections = { documents }
