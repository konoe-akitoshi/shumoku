import { ErrorFactory } from '@praha/error-factory'
import { docsCatalog } from '#lib/server/catalog.js'
import { DocsPath } from '#lib/server/page-source.js'
import { unwrapResult } from '#lib/server/unwrap-result.js'
import type { RequestHandler } from './$types'

// Cloudflare Pages' `_routes.json`: only the home page and the unprefixed form of each top-level
// localized section invoke `functions/[[path]].ts` (redirecting to the visitor's language).
// Localized pages, search indexes, Markdown mirrors and assets stay static.
export const prerender = true

// Legacy redirect sections that have no canonical pages under `pages.ts`.
const LEGACY_SECTIONS = ['guides', 'reference'] as const

class RoutesLimitExceededError extends ErrorFactory({
  name: 'RoutesLimitExceededError',
  message: ({ count }) => `_routes.json: ${count} rules exceed Cloudflare Pages' limits`,
  fields: ErrorFactory.fields<{ count: number }>(),
}) {}

export const GET: RequestHandler = async () => {
  const pages = unwrapResult(await docsCatalog.loadPages())
  const canonicalSections = pages
    .filter((page) => page.value.lang === 'en')
    .map((page) => DocsPath.topSection(page.value.url))
    .filter((section): section is string => typeof section === 'string' && section.length > 0)
  const sections = [...new Set([...canonicalSections, ...LEGACY_SECTIONS])].sort()
  const include = ['/', ...sections.flatMap((section) => [`/${section}`, `/${section}/*`])]
  // Cloudflare's limits: at most 100 rules, each at most 100 characters.
  if (include.length > 100 || include.some((rule) => rule.length > 100)) {
    throw new RoutesLimitExceededError({ count: include.length })
  }
  return new Response(`${JSON.stringify({ version: 1, include, exclude: [] }, null, 2)}\n`, {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  })
}
