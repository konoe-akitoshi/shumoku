import { Result } from '@praha/byethrow'
import { pipe } from '@shumoku/utils'
import MiniSearch from 'minisearch'
import type { Dyn } from 'valof'
import { INDEX_OPTIONS, type SearchDocument } from '#lib/features/search/search.ts'
import { type DocsError, DocsPage } from '#lib/server/page-source.ts'
import { projectDocumentPages } from '../../routes/[lang=lang]/[...document=html]/source'
import { cliCommandPages } from '../../routes/[lang=lang]/cli/commands/[command=html]/source'
import { cliOverviewPages } from '../../routes/[lang=lang]/cli/source'
import { editorDocumentPages } from '../../routes/[lang=lang]/editor/[...document=html]/source'
import { gettingStartedPages } from '../../routes/[lang=lang]/getting-started/source'
import { libraryDocumentPages } from '../../routes/[lang=lang]/library/[...document=html]/source'
import { coreSymbolPages } from '../../routes/[lang=lang]/library/api/[symbol=html]/source'
import { coreIndexPages } from '../../routes/[lang=lang]/library/api/source'
import { libraryOverviewPages } from '../../routes/[lang=lang]/library/source'
import { yamlReferencePages } from '../../routes/[lang=lang]/library/yaml/source'
import { serverDocumentPages } from '../../routes/[lang=lang]/server/[version=html]/[...document=html]/source'
import { serverApiOperationPages } from '../../routes/[lang=lang]/server/[version=html]/api/[operation=html]/source'
import { serverApiIndexPages } from '../../routes/[lang=lang]/server/[version=html]/api/source'
import { serverGuidePages } from '../../routes/[lang=lang]/server/[version=html]/guides/[...slug=html]/source'
import { serverPluginDetailPages } from '../../routes/[lang=lang]/server/[version=html]/plugins/[plugin=html]/source'
import { serverPluginIndexPages } from '../../routes/[lang=lang]/server/[version=html]/plugins/source'
import { serverOverviewPages } from '../../routes/[lang=lang]/server/[version=html]/source'
import { homePages } from '../../routes/[lang=lang]/source'

/** Every canonical documentation page on the site, sorted by URL. */
export const docsPages = Result.unwrap(listPages())

/** Builds a serialized MiniSearch index for the given searchable pages. */
export async function buildSearchIndex(
  pages: readonly Dyn<DocsPage>[],
): Result.ResultAsync<string, DocsError> {
  const documents = await Result.sequence(
    pages.map((page, id) => DocsPage.searchDocument(page, id)),
  )
  if (Result.isFailure(documents)) return documents

  const index = new MiniSearch<SearchDocument>(INDEX_OPTIONS)
  index.addAll(documents.value)

  return Result.succeed(JSON.stringify(index))
}

// Every canonical route's colocated `source.ts`, imported statically for full type checking.
// Omitting a canonical route here fails prerendering because its `.md` alternate link 404s.
function listPages(): Result.Result<readonly Dyn<DocsPage>[], DocsError> {
  return pipe(
    Result.sequence([
      homePages(),
      gettingStartedPages(),
      projectDocumentPages(),
      editorDocumentPages(),
      cliOverviewPages(),
      cliCommandPages(),
      libraryOverviewPages(),
      libraryDocumentPages(),
      yamlReferencePages(),
      coreIndexPages(),
      coreSymbolPages(),
      serverOverviewPages(),
      serverDocumentPages(),
      serverGuidePages(),
      serverApiIndexPages(),
      serverApiOperationPages(),
      serverPluginIndexPages(),
      serverPluginDetailPages(),
    ]),
    Result.map((lists) => lists.flat().sort(DocsPage.compareByUrl)),
  )
}
