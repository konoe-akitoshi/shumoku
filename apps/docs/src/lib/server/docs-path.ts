import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { ErrorFactory } from '@praha/error-factory'
import { Val } from 'valof'
import { ServerVersionsModel } from '#lib/domain/server-docs.ts'
import { type Lang, SiteUrl, siteUrl } from '#lib/domain/site.ts'

export class InvalidDocsPathError extends ErrorFactory({
  name: 'InvalidDocsPathError',
  message: ({ value }) => `DocsPath must start with '/': ${value}`,
  fields: ErrorFactory.fields<{ value: string }>(),
}) {}

export class EmptyPageTitleError extends ErrorFactory({
  name: 'EmptyPageTitleError',
  message: 'PageTitle must not be empty',
}) {}

export type DocsPath = Val<'DocsPath', string>
export const DocsPath = Val.companion<DocsPath>()
  .implSeal((value, seal): Result.Result<DocsPath, InvalidDocsPathError> => {
    const normalized = value.replace(/\.html$/, '').replace(/\/$/, '') || '/'
    if (!normalized.startsWith('/')) {
      return Result.fail(new InvalidDocsPathError({ value }))
    }

    return Result.succeed(seal(normalized))
  })
  .impl(() => ({
    markdownUrl: (path) => SiteUrl.resolve(siteUrl, `${path}.md`),
    markdownParam: (path) => path.slice(1),
    topSection: (path) => path.split('/')[2],
  }))
  .implAssoc(({ seal }) => ({
    fromMarkdownParam: (param: string) => seal(`/${param}`),
    compare: (left: DocsPath, right: DocsPath) => (left < right ? -1 : left > right ? 1 : 0),
    /** The Server version the site opens first, or the home page when there is none. */
    selectedServer: (
      versions: ServerVersionsModel,
      lang: Lang,
    ): Result.Result<DocsPath, InvalidDocsPathError> => {
      const selected = ServerVersionsModel.selected(versions)

      return seal(
        selected
          ? resolve('/[lang=lang]/server/[version=html]', {
              lang,
              version: selected.release.version,
            })
          : resolve('/[lang=lang]', { lang }),
      )
    },
  }))
  .build()

export type PageTitle = Val<'PageTitle', string>
export const PageTitle = Val.companion<PageTitle>()
  .implSeal((value, seal): Result.Result<PageTitle, EmptyPageTitleError> => {
    const trimmed = value.trim()
    if (trimmed.length === 0) {
      return Result.fail(new EmptyPageTitleError())
    }

    return Result.succeed(seal(trimmed))
  })
  .impl(() => ({
    llmsLabel: (title) => title.replace(/[[\]\n]/g, ''),
  }))
  .build()
