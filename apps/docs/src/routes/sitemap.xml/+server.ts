import { docsCatalog } from '#lib/server/catalog.js'
import { DocsPath } from '#lib/server/page-source.js'
import { xmlEscape } from '#lib/server/pages.js'
import { unwrapResult } from '#lib/server/unwrap-result.js'
import type { RequestHandler } from './$types'

export const prerender = true

export const GET: RequestHandler = async () => {
  const pages = unwrapResult(await docsCatalog.loadPages())
  const urls = pages
    .map((page) => `  <url><loc>${xmlEscape(DocsPath.absoluteUrl(page.value.url))}</loc></url>`)
    .join('\n')
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
    { headers: { 'Content-Type': 'application/xml; charset=utf-8' } },
  )
}
