import { DocsPath } from '#lib/server/page-source.js'
import { docsRuntime } from '#lib/server/runtime.js'
import type { RequestHandler } from './$types'

// Cloudflare Pages' `_routes.json`: only the home page and the unprefixed form of each top-level
// localized section invoke `functions/[[path]].ts` (redirecting to the visitor's language).
// Localized pages, search indexes, Markdown mirrors and assets stay static.
export const prerender = true

// Legacy redirect sections that have no canonical pages under `pages.ts`.
const LEGACY_SECTIONS = ['guides', 'reference'] as const

export const GET: RequestHandler = async () => {
  const pages = await docsRuntime.catalog.loadPages()
  const canonicalSections = pages
    .filter((page) => page.value.lang === 'en')
    .map((page) => DocsPath.topSection(page.value.url))
    .filter((section): section is string => typeof section === 'string' && section.length > 0)
  const sections = [...new Set([...canonicalSections, ...LEGACY_SECTIONS])].sort()
  const include = ['/', ...sections.flatMap((section) => [`/${section}`, `/${section}/*`])]
  // Cloudflare's limits: at most 100 rules, each at most 100 characters.
  if (include.length > 100 || include.some((rule) => rule.length > 100)) {
    throw new Error(`_routes.json: ${include.length} rules exceed Cloudflare Pages' limits`)
  }
  return new Response(`${JSON.stringify({ version: 1, include, exclude: [] }, null, 2)}\n`, {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  })
}
