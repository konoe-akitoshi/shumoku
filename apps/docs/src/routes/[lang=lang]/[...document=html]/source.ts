import type { Result } from '@praha/byethrow'
import type { Dyn } from 'valof'
import { LlmsScope } from '#lib/server/llms.ts'
import type { DocsError, DocsPage } from '#lib/server/page-source.ts'
import { RepositoryRoute } from '#lib/server/repository-route.ts'

export const PROJECT_DOCUMENTS = RepositoryRoute.seal({
  owner: 'project',
  servesOverview: true,
  llmsScope: LlmsScope.Overview.create({}),
  fallbackNote: 'document',
})

export const entries = () => RepositoryRoute.entries(PROJECT_DOCUMENTS)

export function projectDocumentPages(): Result.Result<readonly Dyn<DocsPage>[], DocsError> {
  return RepositoryRoute.pages(PROJECT_DOCUMENTS)
}
