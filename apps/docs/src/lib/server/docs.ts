import { Result } from '@praha/byethrow'
import { Val } from 'valof'
import { RepositoryPage, type MissingRepositorySourceError } from '#lib/domain/repository.js'
import type { ServerDocsChannel } from '#lib/domain/server-docs.js'
import { siteUrl, Lang } from '#lib/domain/site.js'
import { prepareRepositoryMarkdown, renderRepositoryPage } from '#lib/features/article/article.js'
import {
  PageContent,
  fallbackNoteText,
  joinBlocks,
  joinText,
  versionNoticeText,
} from '#lib/features/reference/format.js'
import type { ServerVersion } from '#lib/features/versioning/server-version.js'
import { type DocsPath, type EmptyPageTitleError, PageTitle } from '#lib/server/docs-path.js'
import { markdownRenderer } from '#lib/server/markdown-renderer.js'
import { type MarkdownRenderer, absolutizeMarkdownLinks } from '#lib/shared/markdown/markdown.js'

export const langs = Lang.all()

/** One entry per language for routes whose only parameter is the language. */
export const langEntries = () => langs.map((lang) => ({ lang }))

export type RepositoryFilePath = Val<'RepositoryFilePath', string>
export const RepositoryFilePath = Val.companion<RepositoryFilePath>().build()

export type DocumentDescription = Val<'DocumentDescription', string>
export const DocumentDescription = Val.companion<DocumentDescription>().build()

export type FallbackFlag = Val<'FallbackFlag', boolean>
export const FallbackFlag = Val.companion<FallbackFlag>().build()

export type RenderedHtml = Val<'RenderedHtml', string>
export const RenderedHtml = Val.companion<RenderedHtml>().build()

export type RepositoryDocument = Val<
  'RepositoryDocument',
  {
    file: RepositoryFilePath
    title: PageTitle
    description: DocumentDescription
    fallback: FallbackFlag
    html: RenderedHtml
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
        serverVersion?: string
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
          file: RepositoryFilePath.seal(localized.source.file),
          title: title.value,
          description: DocumentDescription.seal(localized.description),
          fallback: FallbackFlag.seal(localized.fallback),
          html: RenderedHtml.seal(html.value),
        }),
      )
    },
  }))
  .build()

export type RepositoryPageId = Val<'RepositoryPageId', string>
export const RepositoryPageId = Val.companion<RepositoryPageId>().build()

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
