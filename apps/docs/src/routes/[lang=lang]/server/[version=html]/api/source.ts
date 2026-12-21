import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { type Dyn, Val } from 'valof'
import {
  serverApiIndexContent,
  serverApiIndexLabels,
} from '#lib/features/reference/server-api/server-api.js'
import { langs } from '#lib/server/docs.js'
import {
  type DocsError,
  DocsPage,
  DocsPath,
  DocsServerMeta,
  PageSource,
  PageTitle,
  SearchIndexing,
  ServerVersionScope,
} from '#lib/server/page-source.js'
import { docsRuntime } from '#lib/server/runtime.js'
import { versionEntries } from '#lib/server/server-docs.js'

export const entries = versionEntries

type ServerApiIndexPage = Val<'ServerApiIndexPage', Record<never, never>, DocsPage>
const ServerApiIndexPage = Val.companion<ServerApiIndexPage>()
  .implTrait(DocsPage, () => ({
    content: async (page) => {
      const versions = await docsRuntime.models.loadServerVersions()
      if (Result.isFailure(versions)) return versions

      const artifactResult = DocsServerMeta.requireArtifact(page.server, versions.value)
      if (Result.isFailure(artifactResult)) return artifactResult
      const artifact = artifactResult.value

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

type ServerApiIndexPageSource = Val<'ServerApiIndexPageSource', Record<never, never>, PageSource>
export const ServerApiIndexPageSource = Val.companion<ServerApiIndexPageSource>()
  .implTrait(PageSource, () => ({
    pages: async (_self) => {
      const versions = await docsRuntime.models.loadServerVersions()
      if (Result.isFailure(versions)) return versions

      return Result.sequence(
        versions.value.versions.flatMap<Result.Result<Dyn<DocsPage>, DocsError>>((artifact) => {
          const version = artifact.release.version
          const scope = ServerVersionScope.fromArtifact(artifact, versions.value)
          if (Result.isFailure(scope)) return [scope]
          const { server, searchScope, llmsScope } = scope.value
          return langs.map((lang) => {
            const labels = serverApiIndexLabels(lang, artifact.references.api.operations.length)
            const title = PageTitle.seal(labels.title)
            if (Result.isFailure(title)) return title

            const url = DocsPath.seal(
              resolve('/[lang=lang]/server/[version=html]/api', { lang, version }),
            )
            if (Result.isFailure(url)) return url

            return Result.succeed(
              ServerApiIndexPage.dyn<DocsPage>(
                ServerApiIndexPage.seal({
                  url: url.value,
                  lang,
                  title: title.value,
                  llmsScope,
                  search: SearchIndexing.Indexed.create({
                    scope: searchScope,
                    heading: title.value,
                  }),
                  server,
                }),
              ),
            )
          })
        }),
      )
    },
  }))
  .build()
