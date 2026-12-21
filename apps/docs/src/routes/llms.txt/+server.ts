import { siteUrl } from '#lib/domain/site.js'
import { docsCatalog } from '#lib/server/catalog.js'
import { LlmsScope, LlmsScopeGroup } from '#lib/server/page-source.js'
import { unwrapResult } from '#lib/server/unwrap-result.js'
import type { RequestHandler } from './$types'

export const prerender = true

export const GET: RequestHandler = async () => {
  const groups = LlmsScopeGroup.groupPages(unwrapResult(await docsCatalog.loadPages()))
  const lines = [
    '# Shumoku documentation',
    '',
    '> Network topology visualization: libraries, CLI and Server.',
    '',
    'Markdown mirrors are generated from the same documentation sources as the human documentation.',
    'Library and CLI documentation follows the current source. Server versions are independent;',
    'next is development, beta is prerelease, and neither implies a stable release.',
    'Choose one language and one Server version. Do not combine APIs from different versions.',
    '',
    '## Documentation indexes',
    '',
    ...groups.map(({ scope, fullScope, pages }) => {
      const url = new URL(`/${fullScope}/llms.txt`, siteUrl).href
      const channel = LlmsScope.channel(scope)
      const description = channel ? ` (${channel})` : ''
      return `- [${fullScope}${description}](${url}): ${pages.length} pages`
    }),
  ]
  return new Response(`${lines.join('\n')}\n`, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  })
}
