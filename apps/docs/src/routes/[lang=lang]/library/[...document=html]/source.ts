import type { Result } from '@praha/byethrow'
import type { Dyn } from 'valof'
import { LlmsScope } from '#lib/server/llms.ts'
import type { DocsError, DocsPage } from '#lib/server/page-source.ts'
import { RepositoryRoute } from '#lib/server/repository-route.ts'

export const LIBRARY_DOCUMENTS = RepositoryRoute.seal({
  owner: 'library',
  servesOverview: false,
  llmsScope: LlmsScope.Library.create({}),
  fallbackNote: 'english',
})

export const entries = () => RepositoryRoute.entries(LIBRARY_DOCUMENTS)

export function libraryDocumentPages(): Result.Result<readonly Dyn<DocsPage>[], DocsError> {
  return RepositoryRoute.pages(LIBRARY_DOCUMENTS)
}
