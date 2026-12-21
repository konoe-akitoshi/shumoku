import { Val } from 'valof'
import { SearchSection } from '#lib/domain/search-section.js'
import type { ServerDocsChannel } from '#lib/domain/server-docs.js'
import type { Lang } from '#lib/domain/site.js'

export type MarkdownBody = Val<'MarkdownBody', string>
export const MarkdownBody = Val.companion<MarkdownBody>().build()

export type PageContent = Val<
  'PageContent',
  {
    markdown: MarkdownBody
    sections: SearchSection[]
  }
>
export const PageContent = Val.companion<PageContent>()
  .implCreate((markdown: string, sections: readonly SearchSection[]) => ({
    markdown: MarkdownBody.seal(markdown),
    sections: [...sections],
  }))
  .implAssoc(({ create }) => ({
    /** A page that search finds as a whole: one section holding all of `text`. */
    single: (page: {
      url: string
      title: string
      blocks: ReadonlyArray<string | undefined | false>
      text: ReadonlyArray<string | undefined | false>
    }): PageContent =>
      create(joinBlocks(page.blocks), [
        SearchSection.create(page.url, page.title, joinText(page.text)),
      ]),
  }))
  .build()

function escapeCell(value: string): string {
  return value.replaceAll('|', '\\|').replace(/\s*\n\s*/g, ' ')
}

export function mdTable(
  headers: readonly string[],
  rows: ReadonlyArray<readonly string[]>,
): string {
  const head = `| ${headers.map(escapeCell).join(' | ')} |`
  const rule = `| ${headers.map(() => '---').join(' | ')} |`
  const body = rows.map((row) => `| ${row.map(escapeCell).join(' | ')} |`)
  return [head, rule, ...body].join('\n')
}

export function joinBlocks(blocks: ReadonlyArray<string | undefined | false>): string {
  return blocks
    .filter((block): block is string => typeof block === 'string' && block.trim().length > 0)
    .join('\n\n')
}

export function joinText(parts: ReadonlyArray<string | undefined | false>): string {
  return parts
    .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Notice shown on non-stable Server version pages; shared with `VersionNotice.svelte`. */
export function versionNoticeText(lang: Lang, channel: ServerDocsChannel): string | undefined {
  if (channel === 'stable') return undefined
  if (channel === 'beta') {
    return lang === 'ja'
      ? 'このドキュメントはServerのプレリリース版を対象としています。'
      : 'This documentation describes a prerelease Server build.'
  }
  return lang === 'ja'
    ? 'このドキュメントは開発中のServerを対象としています。'
    : 'This documentation describes the Server currently in development.'
}

/** Language fallback banner copy; shared with `RepositoryArticle.svelte` and landing pages. */
export function fallbackNoteText(
  lang: Lang,
  kind: 'document' | 'english' = 'document',
): string | undefined {
  if (kind === 'english') {
    return lang === 'ja' ? '日本語版はまだありません。英語の原文を表示しています。' : undefined
  }
  return lang === 'ja'
    ? 'この文書の日本語版はまだありません。原文を表示しています。'
    : 'This document is currently available in Japanese only.'
}
