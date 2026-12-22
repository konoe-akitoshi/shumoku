import { SiteUrl } from '#lib/domain/site.ts'
import { docsPages } from '#lib/server/pages.ts'
import type { RequestHandler } from './$types'

export const prerender = true

export const GET: RequestHandler = () => {
  const pages = docsPages
  const urls = pages
    .map(
      (page) =>
        `  <url><loc>${xmlEscape(SiteUrl.resolve(SiteUrl.docs(), page.value.url))}</loc></url>`,
    )
    .join('\n')
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
    { headers: { 'Content-Type': 'application/xml; charset=utf-8' } },
  )
}

function xmlEscape(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
}
