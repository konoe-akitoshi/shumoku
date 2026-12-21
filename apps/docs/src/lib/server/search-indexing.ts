import { Enum, Val } from 'valof'
import type { ServerDocsArtifact, ServerVersionsModel } from '#lib/domain/server-docs.js'
import type { PageTitle } from '#lib/server/docs-path.js'

export type SearchScope = Val<'SearchScope', 'default' | 'archive' | 'prerelease'>
export const SearchScope = Val.companion<SearchScope>()
  .implAssoc(({ seal }) => ({
    defaultScope: () => seal('default'),
    fromServerArtifact: (artifact: ServerDocsArtifact, versions: ServerVersionsModel) => {
      const { latest, beta } = versions.aliases
      if (artifact.release.version === latest || (!latest && artifact.release.version === beta)) {
        return seal('default')
      }
      return seal(artifact.release.channel === 'stable' ? 'archive' : 'prerelease')
    },
  }))
  .build()

export type SearchIndexing = Enum<
  'SearchIndexing',
  {
    Excluded: Record<never, never>
    Indexed: { scope: SearchScope; heading: PageTitle }
  }
>
export const SearchIndexing = Enum.companion<SearchIndexing>()
  .impl(() => ({
    isIndexed: (indexing): boolean =>
      SearchIndexing.match(indexing, {
        Excluded: () => false,
        Indexed: () => true,
      }),
    isDefault: (indexing): boolean =>
      SearchIndexing.match(indexing, {
        Excluded: () => false,
        Indexed: ({ scope }) => scope === 'default',
      }),
    heading: (indexing, fallback: PageTitle): PageTitle =>
      SearchIndexing.match(indexing, {
        Excluded: () => fallback,
        Indexed: ({ heading }) => heading,
      }),
  }))
  .implAssoc(() => ({
    defaultIndexed: (heading: PageTitle): SearchIndexing =>
      SearchIndexing.Indexed.create({ scope: SearchScope.defaultScope(), heading }),
    forPage: (searchable: boolean, scope: SearchScope, heading: PageTitle): SearchIndexing =>
      searchable
        ? SearchIndexing.Indexed.create({ scope, heading })
        : SearchIndexing.Excluded.create({}),
  }))
  .build()
