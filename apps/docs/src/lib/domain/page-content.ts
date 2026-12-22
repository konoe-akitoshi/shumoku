import { Val } from 'valof'
import { SearchSection } from '#lib/domain/search-section.ts'
import { joinBlocks, joinText } from '#lib/shared/markdown/blocks.ts'

export type PageContent = Val<
  'PageContent',
  {
    markdown: string
    sections: SearchSection[]
  }
>
export const PageContent = Val.companion<PageContent>()
  .implCreate((markdown: string, sections: readonly SearchSection[]) => ({
    markdown,
    sections: [...sections],
  }))
  .implAssoc(({ create }) => ({
    /** A page that search finds as a whole: one section holding all of `text`. */
    single: (page: {
      url: string
      title: string
      blocks: ReadonlyArray<string | undefined | false>
      text: ReadonlyArray<string | undefined | false>
    }): PageContent =>
      create(joinBlocks(page.blocks), [
        SearchSection.create(page.url, page.title, joinText(page.text)),
      ]),
  }))
  .build()
