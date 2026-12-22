import type { Dyn } from 'valof'
import { LlmsScope } from '#lib/server/llms.ts'
import type { DocsPage } from '#lib/server/page-source.ts'
import { RepositoryRoute } from '#lib/server/repository-route.ts'

export const PROJECT_DOCUMENTS = RepositoryRoute.seal({
  owner: 'project',
  servesOverview: true,
  llmsScope: LlmsScope.Overview.create({}),
  fallbackNote: 'document',
})

export const entries = () => RepositoryRoute.entries(PROJECT_DOCUMENTS)

export function projectDocumentPages(): Dyn<DocsPage>[] {
  return RepositoryRoute.pages(PROJECT_DOCUMENTS)
}
