import { error } from '@sveltejs/kit'
import { docsCatalog } from '#lib/server/catalog.js'
import { DocsPath, LlmsScope, LlmsScopeGroup, PageTitle } from '#lib/server/page-source.js'
import { unwrapResult } from '#lib/server/unwrap-result.js'
import type { EntryGenerator, RequestHandler } from './$types'

export const prerender = true

export const entries: EntryGenerator = async () =>
  LlmsScopeGroup.groupPages(unwrapResult(await docsCatalog.loadPages())).map(({ lang, slug }) => ({
    lang,
    scope: slug,
  }))

export const GET: RequestHandler = async ({ params: { lang, scope } }) => {
  const fullScope = `${lang}/${scope}`
  const group = LlmsScopeGroup.groupPages(unwrapResult(await docsCatalog.loadPages())).find(
    (entry) => entry.fullScope === fullScope,
  )
  if (!group) error(404)
  const channel = LlmsScope.channel(group.scope)
  const description = channel ? ` (${channel})` : ''
  const lines = [
    `# Shumoku ${fullScope}${description}`,
    '',
    '> Canonical Markdown documentation index.',
    '',
    ...group.pages.map(
      (page) => `- [${PageTitle.llmsLabel(page.title)}](${DocsPath.markdownUrl(page.url)})`,
    ),
  ]
  return new Response(`${lines.join('\n')}\n`, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  })
}
