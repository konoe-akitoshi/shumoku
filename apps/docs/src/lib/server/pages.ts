import { Result } from '@praha/byethrow'
import { flow } from '@shumoku/utils'
import MiniSearch from 'minisearch'
import type { Dyn } from 'valof'
import { indexOptions, type SearchDocument } from '#lib/features/search/search.js'
import {
  type DocsError,
  DocsPage,
  type DocsPath,
  type PageSource,
} from '#lib/server/page-source.js'
import { ProjectDocumentPageSource } from '../../routes/[lang=lang]/[...document=html]/source'
import { CliCommandsPageSource } from '../../routes/[lang=lang]/cli/commands/[command=html]/source'
import { CliOverviewPageSource } from '../../routes/[lang=lang]/cli/source'
import { EditorDocumentPageSource } from '../../routes/[lang=lang]/editor/[...document=html]/source'
import { GettingStartedPageSource } from '../../routes/[lang=lang]/getting-started/source'
import { LibraryDocumentPageSource } from '../../routes/[lang=lang]/library/[...document=html]/source'
import { CoreSymbolPageSource } from '../../routes/[lang=lang]/library/api/[symbol=html]/source'
import { CoreIndexPageSource } from '../../routes/[lang=lang]/library/api/source'
import { LibraryOverviewPageSource } from '../../routes/[lang=lang]/library/source'
import { YamlReferencePageSource } from '../../routes/[lang=lang]/library/yaml/source'
import { ServerDocumentPageSource } from '../../routes/[lang=lang]/server/[version=html]/[...document=html]/source'
import { ServerApiOperationPageSource } from '../../routes/[lang=lang]/server/[version=html]/api/[operation=html]/source'
import { ServerApiIndexPageSource } from '../../routes/[lang=lang]/server/[version=html]/api/source'
import { ServerGuidesPageSource } from '../../routes/[lang=lang]/server/[version=html]/guides/[...slug=html]/source'
import { ServerPluginDetailPageSource } from '../../routes/[lang=lang]/server/[version=html]/plugins/[plugin=html]/source'
import { ServerPluginIndexPageSource } from '../../routes/[lang=lang]/server/[version=html]/plugins/source'
import { ServerOverviewPageSource } from '../../routes/[lang=lang]/server/[version=html]/source'
import { HomePageSource } from '../../routes/[lang=lang]/source'

/** Build-scoped catalog of every canonical documentation page and its URL index. */
export class DocsCatalog {
  #sources: readonly Dyn<PageSource>[]
  #pages: Result.ResultAsync<readonly Dyn<DocsPage>[], DocsError> | undefined
  #pagesByUrl: Result.ResultAsync<ReadonlyMap<DocsPath, Dyn<DocsPage>>, DocsError> | undefined

  constructor(sources: readonly Dyn<PageSource>[]) {
    this.#sources = sources
  }

  /** Every canonical documentation page on the site, cached for the build and sorted by URL. */
  loadPages(): Result.ResultAsync<readonly Dyn<DocsPage>[], DocsError> {
    this.#pages ??= flow(
      Promise.all(this.#sources.map((source) => source.pages())),
      (results) => Result.sequence(results),
      Result.map((lists) => lists.flat().sort(DocsPage.compareByUrl)),
    )

    return this.#pages
  }

  /** Looks up a canonical documentation page by its root-relative pathname (e.g. `/en/library`). */
  findByPathname(pathname: DocsPath): Result.ResultAsync<Dyn<DocsPage> | undefined, DocsError> {
    this.#pagesByUrl ??= flow(
      this.loadPages(),
      Result.map((pages) => new Map(pages.map((page) => [page.value.url, page]))),
    )

    return flow(
      this.#pagesByUrl,
      Result.map((byUrl) => byUrl.get(pathname)),
    )
  }
}

// Every canonical route's colocated `source.ts`, imported statically for full type checking.
// Omitting a canonical route here fails prerendering because its `.md` alternate link 404s.
export function createPageSources(): readonly Dyn<PageSource>[] {
  const sources: readonly Dyn<PageSource>[] = [
    HomePageSource.dyn<PageSource>(HomePageSource.seal({})),
    GettingStartedPageSource.dyn<PageSource>(GettingStartedPageSource.seal({})),
    ProjectDocumentPageSource.dyn<PageSource>(ProjectDocumentPageSource.seal({})),
    EditorDocumentPageSource.dyn<PageSource>(EditorDocumentPageSource.seal({})),
    CliOverviewPageSource.dyn<PageSource>(CliOverviewPageSource.seal({})),
    CliCommandsPageSource.dyn<PageSource>(CliCommandsPageSource.seal({})),
    LibraryOverviewPageSource.dyn<PageSource>(LibraryOverviewPageSource.seal({})),
    LibraryDocumentPageSource.dyn<PageSource>(LibraryDocumentPageSource.seal({})),
    YamlReferencePageSource.dyn<PageSource>(YamlReferencePageSource.seal({})),
    CoreIndexPageSource.dyn<PageSource>(CoreIndexPageSource.seal({})),
    CoreSymbolPageSource.dyn<PageSource>(CoreSymbolPageSource.seal({})),
    ServerOverviewPageSource.dyn<PageSource>(ServerOverviewPageSource.seal({})),
    ServerDocumentPageSource.dyn<PageSource>(ServerDocumentPageSource.seal({})),
    ServerGuidesPageSource.dyn<PageSource>(ServerGuidesPageSource.seal({})),
    ServerApiIndexPageSource.dyn<PageSource>(ServerApiIndexPageSource.seal({})),
    ServerApiOperationPageSource.dyn<PageSource>(ServerApiOperationPageSource.seal({})),
    ServerPluginIndexPageSource.dyn<PageSource>(ServerPluginIndexPageSource.seal({})),
    ServerPluginDetailPageSource.dyn<PageSource>(ServerPluginDetailPageSource.seal({})),
  ]

  return sources
}

/** Builds a serialized MiniSearch index for the given searchable pages. */
export async function buildSearchIndex(
  pages: readonly Dyn<DocsPage>[],
): Result.ResultAsync<string, DocsError> {
  const documents = Result.sequence(
    await Promise.all(pages.map((page, id) => DocsPage.searchDocument(page, id))),
  )
  if (Result.isFailure(documents)) return documents

  const index = new MiniSearch<SearchDocument>(indexOptions)
  index.addAll(documents.value)

  return Result.succeed(JSON.stringify(index))
}

export function xmlEscape(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
}
