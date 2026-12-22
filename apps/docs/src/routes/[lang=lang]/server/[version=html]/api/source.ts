import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { pipe } from '@shumoku/utils'
import { type Dyn, Val } from 'valof'
import type { ServerDocsArtifact } from '#lib/domain/server-docs.ts'
import { Lang } from '#lib/domain/site.ts'
import {
  serverApiIndexContent,
  serverApiIndexLabels,
} from '#lib/features/reference/server-api/server-api.ts'
import { serverVersions } from '#lib/server/content.ts'
import { type DocsError, DocsPage } from '#lib/server/page-source.ts'
import { versionEntries } from '#lib/server/server-docs.ts'
import { ServerVersionScope } from '#lib/server/server-version-scope.ts'

export const entries = versionEntries

type ServerApiIndexPage = Val<'ServerApiIndexPage', { artifact: ServerDocsArtifact }, DocsPage>
const ServerApiIndexPage = Val.companion<ServerApiIndexPage>()
  .implTrait(DocsPage, () => ({
    content: async (page) => {
      const { artifact } = page
      const version = artifact.release.version

      return Result.succeed(
        serverApiIndexContent(
          page.lang,
          page.url,
          artifact.references.api,
          (operation) =>
            resolve('/[lang=lang]/server/[version=html]/api/[operation=html]', {
              lang: page.lang,
              version,
              operation,
            }),
          artifact.release.channel,
        ),
      )
    },
  }))
  .build()

export function serverApiIndexPages(): Result.Result<readonly Dyn<DocsPage>[], DocsError> {
  return ServerVersionScope.flatMapVersions(serverVersions, (artifact, scope) =>
    Lang.all().map((lang) =>
      pipe(
        DocsPage.fields({
          ...scope,
          lang,
          path: resolve('/[lang=lang]/server/[version=html]/api', {
            lang,
            version: artifact.release.version,
          }),
          title: serverApiIndexLabels(lang, artifact.references.api.operations.length).title,
        }),
        Result.map((fields) =>
          ServerApiIndexPage.dyn<DocsPage>(ServerApiIndexPage.seal({ ...fields, artifact })),
        ),
      ),
    ),
  )
}
