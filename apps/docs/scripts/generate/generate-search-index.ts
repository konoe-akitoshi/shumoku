import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import MiniSearch from 'minisearch'
import { indexOptions, type SearchDocument, searchIndexPath } from '../../src/lib/search'
import { type SearchPage, searchPage } from './search-page'

// Writes the indexes `Search.svelte` loads: per language, the shared documents with the current
// Server release (`default`), and each Server version's pages for search on that version.
const dist = fileURLToPath(new URL('../../dist/', import.meta.url))
const files = (await readdir(dist, { recursive: true }))
  .filter((file) => file.endsWith('.html'))
  .sort()
const pages = (
  await Promise.all(
    files.map(async (file) => searchPage(await readFile(path.join(dist, file), 'utf8'))),
  )
).filter((page): page is SearchPage => page !== undefined)
if (!pages.length) throw new Error('No searchable documentation pages found')

const indexes = pages.reduce((grouped, page) => {
  const keys = [
    ...(page.scope === 'default' ? [searchIndexPath(page.lang)] : []),
    ...(page.version ? [searchIndexPath(page.lang, page.version)] : []),
  ]
  return keys.reduce((all, key) => all.set(key, [...(all.get(key) ?? []), page]), grouped)
}, new Map<string, SearchPage[]>())

for (const [key, members] of indexes) {
  const index = new MiniSearch<SearchDocument>(indexOptions)
  index.addAll(members.map(({ url, page, sections }, id) => ({ id, url, page, sections })))
  const target = path.join(dist, key)
  await mkdir(path.dirname(target), { recursive: true })
  await writeFile(target, JSON.stringify(index))
}
console.log(`[docs] Search indexes generated (${pages.length} pages, ${indexes.size} indexes)`)
