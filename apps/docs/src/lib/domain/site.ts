// The browser loads the modules in `domain/` too, so none of them imports `node:*`.
import * as v from 'valibot'
import { Val } from 'valof'

export const REPOSITORY_URL = 'https://github.com/konoe-akitoshi/shumoku'
export const RAW_REPOSITORY_URL = 'https://raw.githubusercontent.com/konoe-akitoshi/shumoku'

export const SITE_NAME = 'Shumoku Docs'

export const LocaleSchema = v.picklist(['en', 'ja'])

export type SiteUrl = Val<'SiteUrl', string>
export const SiteUrl = Val.companion<SiteUrl>()
  .impl(() => ({
    /** The absolute URL of `path` on the site. */
    resolve: (site, path: string): string => new URL(path, site).href,
  }))
  .implAssoc(({ seal }) => ({
    docs: () => seal('https://docs.shumoku.dev'),
  }))
  .build()

export type DocumentTitle = Val<'DocumentTitle', string>
export const DocumentTitle = Val.companion<DocumentTitle>()
  .implAssoc(({ seal }) => ({
    forPage: (title: string, isHome: boolean): DocumentTitle =>
      seal(isHome || title === SITE_NAME ? SITE_NAME : `${title} · ${SITE_NAME}`),
  }))
  .build()

export type Lang = Val<'Lang', 'en' | 'ja'>
export const Lang = Val.companion<Lang>()
  .impl(({ seal }) => ({
    alternate: (lang) => seal(lang === 'ja' ? 'en' : 'ja'),
    /** The value for `lang`, which as a Val cannot index an object. */
    pick: <T>(lang: Lang, values: { readonly en: T; readonly ja: T }): T =>
      lang === 'ja' ? values.ja : values.en,
  }))
  .implAssoc(({ seal }) => ({
    all: () => [seal('en'), seal('ja')] as const,
    parse: (value: string): Lang | undefined =>
      value === 'en' || value === 'ja' ? seal(value) : undefined,
  }))
  .build()

/** The GitHub page of `file` at `ref` in the repository. */
export function repositoryFileUrl(ref: string, file: string): string {
  return `${REPOSITORY_URL}/blob/${ref}/${file}`
}
