export const siteName = 'Shumoku Docs'
export const siteUrl = 'https://docs.shumoku.dev'

export type Lang = 'en' | 'ja'

export function pageTitle(title: string, isHome = false): string {
  return isHome || title === siteName ? siteName : `${title} · ${siteName}`
}
