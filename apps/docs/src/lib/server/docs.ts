import { Result } from '@praha/byethrow'
import { Val } from 'valof'
import type { RepositoryPage } from '#lib/domain/model.js'
import { Lang } from '#lib/domain/site.js'
import {
  localizedPage,
  type MissingRepositorySourceError,
  renderRepositoryPage,
} from '#lib/features/repository-docs/repository-docs.js'
import { PageTitle } from '#lib/server/page-source.js'
import { docsRuntime } from '#lib/server/runtime.js'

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
export const RepositoryDocument = Val.companion<RepositoryDocument>().build()

/** A repository Markdown page as the page component shows it. */
export async function repositoryDocument(
  page: RepositoryPage,
  pages: readonly RepositoryPage[],
  lang: Lang,
  sourceRef: string,
  serverVersion?: string,
): Result.ResultAsync<RepositoryDocument, MissingRepositorySourceError> {
  const localizedResult = localizedPage(page, lang)
  if (Result.isFailure(localizedResult)) return localizedResult
  const localized = localizedResult.value

  const html = await renderRepositoryPage(page, pages, lang, sourceRef, docsRuntime.markdown, {
    stripTitle: true,
    ...(serverVersion ? { serverVersion } : {}),
  })
  if (Result.isFailure(html)) return html

  return Result.succeed(
    RepositoryDocument.seal({
      file: RepositoryFilePath.seal(localized.source.file),
      title: PageTitle.seal(localized.title),
      description: DocumentDescription.seal(localized.description),
      fallback: FallbackFlag.seal(localized.fallback),
      html: RenderedHtml.seal(html.value),
    }),
  )
}
