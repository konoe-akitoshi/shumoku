import type { ServerDocsChannel } from '#lib/domain/server-docs.ts'
import type { Lang } from '#lib/domain/site.ts'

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
