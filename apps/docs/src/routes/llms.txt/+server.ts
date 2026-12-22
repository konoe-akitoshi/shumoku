import { siteUrl, SiteUrl } from '#lib/domain/site.ts'
import { LlmsScopeGroup } from '#lib/server/llms-scope-group.ts'
import { LlmsScope } from '#lib/server/llms.ts'
import { docsPages } from '#lib/server/pages.ts'
import type { RequestHandler } from './$types'

export const prerender = true

export const GET: RequestHandler = () => {
  const groups = LlmsScopeGroup.groupPages(docsPages)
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
      const url = SiteUrl.resolve(siteUrl, `/${fullScope}/llms.txt`)
      const channel = LlmsScope.channel(scope)
      const description = channel ? ` (${channel})` : ''
      return `- [${fullScope}${description}](${url}): ${pages.length} pages`
    }),
  ]
  return new Response(`${lines.join('\n')}\n`, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  })
}
