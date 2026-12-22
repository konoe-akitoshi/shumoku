import type { Result } from '@praha/byethrow'
import type { Dyn } from 'valof'
import { LlmsScope } from '#lib/server/llms.ts'
import type { DocsError, DocsPage } from '#lib/server/page-source.ts'
import { RepositoryRoute } from '#lib/server/repository-route.ts'

export const EDITOR_DOCUMENTS = RepositoryRoute.seal({
  owner: 'editor',
  servesOverview: true,
  llmsScope: LlmsScope.Overview.create({}),
  fallbackNote: 'document',
})

export const entries = () => RepositoryRoute.entries(EDITOR_DOCUMENTS)

export function editorDocumentPages(): Result.Result<readonly Dyn<DocsPage>[], DocsError> {
  return RepositoryRoute.pages(EDITOR_DOCUMENTS)
}
