import { Val } from 'valof'

/** A page's top, before its first heading, or one of its `h2` / `h3` sections. */
export type SearchSection = Val<
  'SearchSection',
  {
    /** The page's path, with `#heading` for a section. */
    url: string
    title: string
    text: string
  }
>
export const SearchSection = Val.companion<SearchSection>()
  .implCreate((url: string, title: string, text: string) => ({
    url,
    title,
    text,
  }))
  .build()
