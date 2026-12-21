import { Val } from 'valof'

export type SearchUrl = Val<'SearchUrl', string>
export const SearchUrl = Val.companion<SearchUrl>().build()

export type SearchTitle = Val<'SearchTitle', string>
export const SearchTitle = Val.companion<SearchTitle>().build()

export type SearchText = Val<'SearchText', string>
export const SearchText = Val.companion<SearchText>().build()

/** A page's top, before its first heading, or one of its `h2` / `h3` sections. */
export type SearchSection = Val<
  'SearchSection',
  {
    /** The page's path, with `#heading` for a section. */
    url: SearchUrl
    title: SearchTitle
    text: SearchText
  }
>
export const SearchSection = Val.companion<SearchSection>()
  .implCreate((url: string, title: string, text: string) => ({
    url: SearchUrl.seal(url),
    title: SearchTitle.seal(title),
    text: SearchText.seal(text),
  }))
  .build()
