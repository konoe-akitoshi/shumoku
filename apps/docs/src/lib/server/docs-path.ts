import { resolve } from '$app/paths'
import { Val } from 'valof'
import { ServerVersionsModel } from '#lib/domain/server-docs.ts'
import { type Lang, SiteUrl } from '#lib/domain/site.ts'

export type DocsPath = Val<'DocsPath', string>
export const DocsPath = Val.companion<DocsPath>()
  .implSeal((value, sealed): DocsPath => {
    if (!value.startsWith('/')) {
      throw new Error(`DocsPath must start with '/': ${value}`)
    }
    if (value.endsWith('.html') || (value.length > 1 && value.endsWith('/'))) {
      throw new Error(`DocsPath must be normalized: ${value}`)
    }

    return sealed()
  })
  .implCreate((value: string) => value.replace(/\.html$/, '').replace(/\/$/, '') || '/')
  .impl(() => ({
    markdownUrl: (path) => SiteUrl.resolve(SiteUrl.docs(), `${path}.md`),
    markdownParam: (path) => path.slice(1),
    topSection: (path) => path.split('/')[2],
  }))
  .implAssoc(({ create }) => ({
    fromMarkdownParam: (param: string) => create(`/${param}`),
    compare: (left: DocsPath, right: DocsPath) => (left < right ? -1 : left > right ? 1 : 0),
    /** The Server version the site opens first, or the home page when there is none. */
    selectedServer: (versions: ServerVersionsModel, lang: Lang): DocsPath => {
      const selected = ServerVersionsModel.selected(versions)

      return create(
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
  .implSeal((value, sealed): PageTitle => {
    if (value.length === 0 || value !== value.trim()) {
      throw new Error('PageTitle must be a trimmed non-empty string')
    }

    return sealed()
  })
  .implCreate((value: string) => value.trim())
  .impl(() => ({
    llmsLabel: (title) => title.replace(/[[\]\n]/g, ''),
  }))
  .build()
