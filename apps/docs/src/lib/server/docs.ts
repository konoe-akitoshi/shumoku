import { Result } from '@praha/byethrow'
import { Val } from 'valof'
import { RepositoryPage } from '#lib/domain/repository.js'
import type { MissingRepositorySourceError } from '#lib/domain/repository.js'
import { Lang } from '#lib/domain/site.js'
import { renderRepositoryPage } from '#lib/features/article/article.js'
import { markdownRenderer } from '#lib/server/markdown-renderer.js'
import { type EmptyPageTitleError, PageTitle } from '#lib/server/page-source.js'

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
