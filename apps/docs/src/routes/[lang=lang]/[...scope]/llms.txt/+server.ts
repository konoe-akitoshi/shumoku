import { error } from '@sveltejs/kit'
import { DocsPath, PageTitle } from '#lib/server/docs-path.js'
import { LlmsScopeGroup } from '#lib/server/llms-scope-group.js'
import { LlmsScope } from '#lib/server/llms.js'
import { docsPages } from '#lib/server/pages.js'
import type { EntryGenerator, RequestHandler } from './$types'

export const prerender = true

export const entries: EntryGenerator = () =>
  LlmsScopeGroup.groupPages(docsPages).map(({ lang, slug }) => ({
    lang,
    scope: slug,
  }))

export const GET: RequestHandler = ({ params: { lang, scope } }) => {
  const fullScope = `${lang}/${scope}`
  const group = LlmsScopeGroup.groupPages(docsPages).find((entry) => entry.fullScope === fullScope)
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
