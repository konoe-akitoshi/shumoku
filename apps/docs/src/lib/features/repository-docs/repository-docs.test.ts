import assert from 'node:assert/strict'
import { Result } from '@praha/byethrow'
import { describe, test } from 'vitest'
import { RepositoryPage } from '#lib/domain/model.js'
import { localizedPage, prepareRepositoryMarkdown } from './repository-docs'

const overviewPage = Result.unwrap(
  RepositoryPage.fromRaw(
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
      prepareRepositoryMarkdown(overviewPage, [overviewPage], 'en', 'main', {
        stripTitle: true,
      }),
    )
    assert.equal(
      md,
      '<picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/konoe-akitoshi/shumoku/main/assets/dark.png 1x, https://raw.githubusercontent.com/konoe-akitoshi/shumoku/main/assets/dark@2x.png 2x"><img src="https://raw.githubusercontent.com/konoe-akitoshi/shumoku/main/assets/light.png" alt="Demo"></picture>',
    )
  })

  test('fails with MissingRepositorySourceError when a page has no sources', () => {
    const emptyPage = Result.unwrap(
      RepositoryPage.fromRaw(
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
    const result = localizedPage(emptyPage, 'en')
    assert.equal(Result.isFailure(result), true)
    if (Result.isFailure(result)) {
      assert.equal(result.error.name, 'MissingRepositorySourceError')
      assert.equal(result.error.pageId, 'empty-page')
    }
  })
})
