import { error } from '@sveltejs/kit'
import { groupPagesByLlmsScope, loadDocsPages } from '#lib/server/pages.js'
import { siteUrl } from '#lib/site.js'
import type { EntryGenerator, RequestHandler } from './$types'

export const prerender = true

export const entries: EntryGenerator = async () =>
  groupPagesByLlmsScope(await loadDocsPages()).map(({ lang, scope }) => ({ lang, scope }))

export const GET: RequestHandler = async ({ params: { lang, scope } }) => {
  const fullScope = `${lang}/${scope}`
  const group = groupPagesByLlmsScope(await loadDocsPages()).find(
    (entry) => entry.fullScope === fullScope,
  )
  if (!group) error(404)
  const channel = group.pages[0]?.server?.channel
  const description = channel ? ` (${channel})` : ''
  const lines = [
    `# Shumoku ${fullScope}${description}`,
    '',
    '> Canonical Markdown documentation index.',
    '',
    ...group.pages.map(
      (page) =>
        `- [${page.title.replace(/[[\]\n]/g, '')}](${new URL(`${page.url}.md`, siteUrl).href})`,
    ),
  ]
  return new Response(`${lines.join('\n')}\n`, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  })
}
