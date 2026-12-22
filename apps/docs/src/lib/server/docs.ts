import { Result } from '@praha/byethrow'
import { Val } from 'valof'
import { fallbackNoteText, versionNoticeText } from '#lib/domain/notices.ts'
import { PageContent } from '#lib/domain/page-content.ts'
import { RepositoryPage, type MissingRepositorySourceError } from '#lib/domain/repository.ts'
import type { ServerDocsChannel } from '#lib/domain/server-docs.ts'
import { Lang, SiteUrl } from '#lib/domain/site.ts'
import { prepareRepositoryMarkdown, RepositoryLinks } from '#lib/features/article/article.ts'
import { repositoryDocs } from '#lib/server/content.ts'
import { type DocsPath, type EmptyPageTitleError, PageTitle } from '#lib/server/docs-path.ts'
import { markdownRenderer } from '#lib/server/markdown-renderer.ts'
import { DocsResourceNotFoundError } from '#lib/server/page-source.ts'
import { joinBlocks, joinText } from '#lib/shared/markdown/blocks.ts'
import { absolutizeMarkdownLinks } from '#lib/shared/markdown/markdown.ts'

/** One entry per language for routes whose only parameter is the language. */
export const langEntries = () => Lang.all().map((lang) => ({ lang }))

/** What a page shows after its Markdown: as Markdown blocks, and as the text search finds. */
export type PageOutro = Val<'PageOutro', { blocks: string[]; text: string[] }>
export const PageOutro = Val.companion<PageOutro>().build()

export type RepositoryDocument = Val<
  'RepositoryDocument',
  {
    file: string
    title: PageTitle
    description: string
    fallback: boolean
    html: string
  }
>
export const RepositoryDocument = Val.companion<RepositoryDocument>()
  .implAssoc(({ seal }) => ({
    /** A repository Markdown page as the page component shows it. `links` defaults to the repository's. */
    render: async (
      page: RepositoryPage,
      lang: Lang,
      links: RepositoryLinks | undefined,
    ): Result.ResultAsync<
      RepositoryDocument,
      MissingRepositorySourceError | EmptyPageTitleError
    > => {
      const localizedResult = RepositoryPage.localized(page, lang)
      if (Result.isFailure(localizedResult)) return localizedResult
      const localized = localizedResult.value

      const title = PageTitle.seal(localized.title)
      if (Result.isFailure(title)) return title

      const prepared = prepareRepositoryMarkdown(
        page,
        lang,
        links ?? RepositoryLinks.fromRepository(repositoryDocs),
      )
      if (Result.isFailure(prepared)) return prepared

      return Result.succeed(
        seal({
          file: localized.source.file,
          title: title.value,
          description: localized.description,
          fallback: localized.fallback,
          html: await markdownRenderer.render(prepared.value),
        }),
      )
    },
  }))
  .build()

/** The repository page with `id`. */
export function requireRepositoryPage(
  id: string,
): Result.Result<RepositoryPage, DocsResourceNotFoundError> {
  const page = repositoryDocs.pages.find((candidate) => candidate.id === id)
  if (!page) return Result.fail(new DocsResourceNotFoundError({ kind: 'Repository document', id }))

  return Result.succeed(page)
}

/**
 * The content of a repository Markdown page. It opens with `lead` (default the source file and the
 * description), and `title` (default the page's own) names its first search section.
 */
export async function repositoryPageContent(options: {
  page: RepositoryPage
  lang: Lang
  url: DocsPath
  fallbackNote: 'document' | 'english'
  links?: RepositoryLinks
  channel?: ServerDocsChannel
  title?: string
  lead?: readonly string[]
  outro?: PageOutro
}): Result.ResultAsync<PageContent, MissingRepositorySourceError> {
  const { page, lang, url, links = RepositoryLinks.fromRepository(repositoryDocs) } = options
  const localizedResult = RepositoryPage.localized(page, lang)
  if (Result.isFailure(localizedResult)) return localizedResult
  const localized = localizedResult.value

  const prepared = prepareRepositoryMarkdown(page, lang, links)
  if (Result.isFailure(prepared)) return prepared

  const content = await markdownPageContent({
    url,
    title: options.title ?? localized.title,
    intro: [
      options.channel && versionNoticeText(lang, options.channel),
      ...(options.lead ?? [localized.source.file, localized.description]),
      localized.fallback && fallbackNoteText(lang, options.fallbackNote),
    ],
    body: prepared.value,
    outro: options.outro,
  })

  return Result.succeed(content)
}

/** The content of a page that shows the Markdown `body` between generated text. */
export async function markdownPageContent(page: {
  url: DocsPath
  title: string
  intro: ReadonlyArray<string | undefined | false>
  body: string
  outro?: PageOutro | undefined
}): Promise<PageContent> {
  const { url, title, intro, body, outro } = page

  return PageContent.create(
    joinBlocks([...intro, absolutizeMarkdownLinks(body, SiteUrl.docs()), ...(outro?.blocks ?? [])]),
    await markdownRenderer.searchSections(body, url, title, {
      intro: joinText(intro),
      outro: joinText(outro?.text ?? []),
    }),
  )
}
