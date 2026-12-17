import type { RepositoryPage } from '#lib/docs-model.js'
import { localizedPage, renderRepositoryPage } from '#lib/repository-docs.js'
import type { Lang } from '#lib/site.js'

export const langs = ['en', 'ja'] as const

/** One entry per language for routes whose only parameter is the language. */
export const langEntries = () => langs.map((lang) => ({ lang }))

/** A repository Markdown page as the page component shows it. */
export async function repositoryDocument(
  page: RepositoryPage,
  pages: RepositoryPage[],
  lang: Lang,
  sourceRef: string,
  serverVersion?: string,
) {
  const localized = localizedPage(page, lang)
  return {
    file: localized.source.file,
    title: localized.title,
    description: localized.description,
    fallback: localized.fallback,
    html: await renderRepositoryPage(page, pages, lang, sourceRef, {
      stripTitle: true,
      ...(serverVersion ? { serverVersion } : {}),
    }),
  }
}

export type RepositoryDocument = Awaited<ReturnType<typeof repositoryDocument>>
