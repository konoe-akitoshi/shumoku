import { Result } from '@praha/byethrow'
import { Val } from 'valof'
import { RepositoryPage, type MissingRepositorySourceError } from '#lib/domain/repository.ts'
import type { ServerDocsChannel } from '#lib/domain/server-docs.ts'
import type { ServerVersion } from '#lib/domain/server-version.ts'
import { siteUrl, Lang } from '#lib/domain/site.ts'
import { prepareRepositoryMarkdown, renderRepositoryPage } from '#lib/features/article/article.ts'
import {
  PageContent,
  fallbackNoteText,
  joinBlocks,
  joinText,
  versionNoticeText,
} from '#lib/features/reference/format.ts'
import { repositoryDocs } from '#lib/server/content.ts'
import { type DocsPath, type EmptyPageTitleError, PageTitle } from '#lib/server/docs-path.ts'
import { markdownRenderer } from '#lib/server/markdown-renderer.ts'
import { DocsResourceNotFoundError } from '#lib/server/page-source.ts'
import { type MarkdownRenderer, absolutizeMarkdownLinks } from '#lib/shared/markdown/markdown.ts'

export const langs = Lang.all()

/** One entry per language for routes whose only parameter is the language. */
export const langEntries = () => langs.map((lang) => ({ lang }))

export type RepositoryDocument = Val<
  'RepositoryDocument',
  {
    file: string
    title: PageTitle
    description: string
    fallback: boolean
    html: string
  }
>
export const RepositoryDocument = Val.companion<RepositoryDocument>()
  .implAssoc(({ seal }) => ({
    /** A repository Markdown page as the page component shows it. */
    render: async (
      page: RepositoryPage,
      options: {
        pages: readonly RepositoryPage[]
        lang: Lang
        sourceRef: string
        serverVersion?: ServerVersion
      },
    ): Result.ResultAsync<
      RepositoryDocument,
      MissingRepositorySourceError | EmptyPageTitleError
    > => {
      const { pages, lang, sourceRef, serverVersion } = options
      const localizedResult = RepositoryPage.localized(page, lang)
      if (Result.isFailure(localizedResult)) return localizedResult
      const localized = localizedResult.value

      const title = PageTitle.seal(localized.title)
      if (Result.isFailure(title)) return title

      const html = await renderRepositoryPage(page, pages, lang, sourceRef, markdownRenderer, {
        stripTitle: true,
        ...(serverVersion ? { serverVersion } : {}),
      })
      if (Result.isFailure(html)) return html

      return Result.succeed(
        seal({
          file: localized.source.file,
          title: title.value,
          description: localized.description,
          fallback: localized.fallback,
          html: html.value,
        }),
      )
    },
  }))
  .build()

/** The repository page with `id`. */
export function requireRepositoryPage(
  id: string,
): Result.Result<RepositoryPage, DocsResourceNotFoundError> {
  const page = repositoryDocs.pages.find((candidate) => candidate.id === id)
  if (!page) return Result.fail(new DocsResourceNotFoundError({ kind: 'Repository document', id }))

  return Result.succeed(page)
}

/** Shared Markdown + search section builder for repository Markdown documents. */
export async function repositoryPageContent(options: {
  page: RepositoryPage
  pages: readonly RepositoryPage[]
  lang: Lang
  url: DocsPath
  sourceRef: string
  renderer: MarkdownRenderer
  fallbackNote?: 'document' | 'english'
  serverVersion?: ServerVersion
  channel?: ServerDocsChannel
}): Result.ResultAsync<PageContent, MissingRepositorySourceError> {
  const {
    page,
    pages,
    lang,
    url,
    sourceRef,
    renderer,
    fallbackNote = 'document',
    serverVersion,
    channel,
  } = options
  const localizedResult = RepositoryPage.localized(page, lang)
  if (Result.isFailure(localizedResult)) return localizedResult
  const localized = localizedResult.value

  const preparedResult = prepareRepositoryMarkdown(page, pages, lang, sourceRef, {
    stripTitle: true,
    ...(serverVersion ? { serverVersion } : {}),
  })
  if (Result.isFailure(preparedResult)) return preparedResult
  const prepared = preparedResult.value

  const notice = channel ? versionNoticeText(lang, channel) : undefined
  const fallback = localized.fallback ? fallbackNoteText(lang, fallbackNote) : undefined

  return Result.succeed(
    PageContent.create(
      joinBlocks([
        notice,
        localized.source.file,
        localized.description,
        fallback,
        absolutizeMarkdownLinks(prepared, siteUrl),
      ]),
      await renderer.searchSections(prepared, url, localized.title, {
        intro: joinText([notice, localized.source.file, localized.description, fallback]),
      }),
    ),
  )
}
