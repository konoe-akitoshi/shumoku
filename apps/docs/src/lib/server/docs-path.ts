import { resolve } from '$app/paths'
import { Val } from 'valof'
import { ServerVersionsModel } from '#lib/domain/server-docs.ts'
import { type Lang, SiteUrl } from '#lib/domain/site.ts'

export type DocsPath = Val<'DocsPath', string>
export const DocsPath = Val.companion<DocsPath>()
  .implSeal((value, seal): DocsPath => {
    const normalized = value.replace(/\.html$/, '').replace(/\/$/, '') || '/'
    if (!normalized.startsWith('/')) {
      throw new Error(`DocsPath must start with '/': ${value}`)
    }

    return seal(normalized)
  })
  .impl(() => ({
    markdownUrl: (path) => SiteUrl.resolve(SiteUrl.docs(), `${path}.md`),
    markdownParam: (path) => path.slice(1),
    topSection: (path) => path.split('/')[2],
  }))
  .implAssoc(({ seal }) => ({
    fromMarkdownParam: (param: string) => seal(`/${param}`),
    compare: (left: DocsPath, right: DocsPath) => (left < right ? -1 : left > right ? 1 : 0),
    /** The Server version the site opens first, or the home page when there is none. */
    selectedServer: (versions: ServerVersionsModel, lang: Lang): DocsPath => {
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
  .implSeal((value, seal): PageTitle => {
    const trimmed = value.trim()
    if (trimmed.length === 0) throw new Error('PageTitle must not be empty')

    return seal(trimmed)
  })
  .impl(() => ({
    llmsLabel: (title) => title.replace(/[[\]\n]/g, ''),
  }))
  .build()
