import { resolve } from '$app/paths'
import { type Dyn, Val } from 'valof'
import type { ApiOperation } from '#lib/domain/reference.ts'
import type { ServerDocsArtifact } from '#lib/domain/server-docs.ts'
import { Lang } from '#lib/domain/site.ts'
import { serverApiOperationContent } from '#lib/features/reference/server-api/server-api.ts'
import { serverVersions } from '#lib/server/content.ts'
import { DocsPage } from '#lib/server/page-source.ts'
import { ServerVersionScope } from '#lib/server/server-version-scope.ts'

export const entries = () =>
  serverVersions.versions.flatMap((artifact) =>
    artifact.references.api.operations.flatMap((operation) =>
      Lang.all().map((lang) => ({
        lang,
        version: artifact.release.version,
        operation: operation.id,
      })),
    ),
  )

type ServerApiOperationPage = Val<
  'ServerApiOperationPage',
  { artifact: ServerDocsArtifact; operation: ApiOperation },
  DocsPage
>
const ServerApiOperationPage = Val.companion<ServerApiOperationPage>()
  .implTrait(DocsPage, () => ({
    content: async (page) =>
      serverApiOperationContent(
        page.lang,
        page.url,
        page.artifact.references.api.api,
        page.operation,
        page.artifact.release.channel,
      ),
  }))
  .build()

export function serverApiOperationPages(): Dyn<DocsPage>[] {
  return ServerVersionScope.flatMapVersions(serverVersions, (artifact, scope) =>
    artifact.references.api.operations.flatMap((operation) =>
      Lang.all().map((lang) =>
        ServerApiOperationPage.dyn<DocsPage>(
          ServerApiOperationPage.seal({
            ...DocsPage.fields({
              ...scope,
              lang,
              path: resolve('/[lang=lang]/server/[version=html]/api/[operation=html]', {
                lang,
                version: artifact.release.version,
                operation: operation.id,
              }),
              title: operation.summary,
            }),
            artifact,
            operation,
          }),
        ),
      ),
    ),
  )
}
