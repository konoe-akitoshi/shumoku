import assert from 'node:assert/strict'
import { Result } from '@praha/byethrow'
import { describe, test } from 'vitest'
import { RepositoryPage } from '#lib/domain/repository.ts'
import { Lang } from '#lib/domain/site.ts'
import { fromRaw } from '#lib/shared/testing-utils.ts'
import { prepareRepositoryMarkdown, RepositoryLinks } from './article'

const overviewPage = Result.unwrap(
  fromRaw(
    RepositoryPage.seal,
    {
      id: 'project-overview',
      owner: 'project',
      route: 'overview',
      kind: 'overview',
      audience: 'user',
      publication: 'public',
      searchable: true,
      canonicalLocale: 'en',
      title: { en: 'Shumoku' },
      description: { en: 'Overview' },
      sources: {
        en: {
          locale: 'en',
          file: 'README.md',
          body: [
            '# Shumoku',
            '',
            '<picture><source media="(prefers-color-scheme: dark)" srcset="assets/dark.png 1x, assets/dark@2x.png 2x"><img src="assets/light.png" alt="Demo"></picture>',
          ].join('\n'),
        },
      },
    },
    'overviewPage',
  ),
)

describe('prepareRepositoryMarkdown', () => {
  test('rewrites relative srcset candidates and src attributes to raw GitHub URLs', () => {
    const md = Result.unwrap(
      prepareRepositoryMarkdown(
        overviewPage,
        Lang.seal('en'),
        RepositoryLinks.seal({ pages: [overviewPage], ref: 'main', serverVersion: undefined }),
      ),
    )
    assert.equal(
      md,
      '<picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/konoe-akitoshi/shumoku/main/assets/dark.png 1x, https://raw.githubusercontent.com/konoe-akitoshi/shumoku/main/assets/dark@2x.png 2x"><img src="https://raw.githubusercontent.com/konoe-akitoshi/shumoku/main/assets/light.png" alt="Demo"></picture>',
    )
  })

  test('fails with MissingRepositorySourceError when a page has no sources', () => {
    const emptyPage = Result.unwrap(
      fromRaw(
        RepositoryPage.seal,
        {
          id: 'empty-page',
          owner: 'project',
          route: 'empty',
          kind: 'guide',
          audience: 'user',
          publication: 'public',
          searchable: true,
          canonicalLocale: 'en',
          title: {},
          description: {},
          sources: {},
        },
        'emptyPage',
      ),
    )
    const result = RepositoryPage.localized(emptyPage, Lang.seal('en'))
    assert.equal(Result.isFailure(result), true)
    if (Result.isFailure(result)) {
      assert.equal(result.error.name, 'MissingRepositorySourceError')
      assert.equal(result.error.pageId, 'empty-page')
    }
  })
})
