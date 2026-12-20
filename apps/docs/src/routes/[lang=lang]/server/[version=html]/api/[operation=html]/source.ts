import { resolve } from '$app/paths'
import { Val } from 'valof'
import { serverApiOperationContent } from '#lib/reference/server-api.js'
import { langs } from '#lib/server/docs.js'
import {
  DocsPage,
  DocsPath,
  DocsServerMeta,
  PageSource,
  PageTitle,
  SearchIndexing,
  ServerVersionScope,
} from '#lib/server/page-source.js'
import { docsRuntime } from '#lib/server/runtime.js'

export const entries = async () =>
  (await docsRuntime.models.loadServerVersions()).versions.flatMap((artifact) =>
    artifact.references.api.operations.flatMap((operation) =>
      langs.map((lang) => ({ lang, version: artifact.release.version, operation: operation.id })),
    ),
  )

type ApiOperationId = Val<'ApiOperationId', string>
const ApiOperationId = Val.companion<ApiOperationId>().build()

type ServerApiOperationPage = Val<
  'ServerApiOperationPage',
  { operationId: ApiOperationId },
  DocsPage
>
const ServerApiOperationPage = Val.companion<ServerApiOperationPage>()
  .implTrait(DocsPage, () => ({
    content: async (page) => {
      const versions = await docsRuntime.models.loadServerVersions()
      const artifact = DocsServerMeta.requireArtifact(page.server, versions)
      const operation = artifact.references.api.operations.find(({ id }) => id === page.operationId)
      if (!operation) {
        throw new Error(
          `Server ${artifact.release.version} API operation not found: ${page.operationId}`,
        )
      }
      return serverApiOperationContent(
        page.lang,
        page.url,
        artifact.references.api.api,
        operation,
        artifact.release.channel,
      )
    },
  }))
  .build()

type ServerApiOperationPageSource = Val<
  'ServerApiOperationPageSource',
  Record<never, never>,
  PageSource
>
export const ServerApiOperationPageSource = Val.companion<ServerApiOperationPageSource>()
  .implTrait(PageSource, () => ({
    pages: async (_self) => {
      const versions = await docsRuntime.models.loadServerVersions()
      return versions.versions.flatMap((artifact) => {
        const version = artifact.release.version
        const { server, searchScope, llmsScope } = ServerVersionScope.fromArtifact(
          artifact,
          versions,
        )
        return artifact.references.api.operations.flatMap((operation) =>
          langs.map((lang) => {
            const title = PageTitle.seal(operation.summary)
            return ServerApiOperationPage.dyn<DocsPage>(
              ServerApiOperationPage.seal({
                url: DocsPath.seal(
                  resolve('/[lang=lang]/server/[version=html]/api/[operation=html]', {
                    lang,
                    version,
                    operation: operation.id,
                  }),
                ),
                lang,
                title,
                llmsScope,
                search: SearchIndexing.Indexed.create({ scope: searchScope, heading: title }),
                server,
                operationId: ApiOperationId.seal(operation.id),
              }),
            )
          }),
        )
      })
    },
  }))
  .build()
