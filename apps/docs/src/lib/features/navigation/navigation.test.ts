import { Result } from '@praha/byethrow'
import { expect, test } from 'vitest'
import { RepositoryDocsModel, RepositoryPage } from '#lib/domain/repository.ts'
import { ArtifactNavigation, type ServerDocsArtifact } from '#lib/domain/server-docs.ts'
import { Lang } from '#lib/domain/site.ts'
import { fromRaw } from '#lib/shared/testing-utils.ts'
import { DocsNavigationItem, DocsSection } from './navigation'

const repository = RepositoryDocsModel.seal({ sourceCommit: 'test', pages: [] })

test('intro and product pages are standalone entries, not artificial groups', () => {
  for (const lang of Lang.all()) {
    expect(DocsSection.all(lang, `/${lang}/server/next`)[0]?.label).toBe(
      lang === 'ja' ? 'はじめに' : 'Start here',
    )
    const intro = Result.unwrap(
      DocsNavigationItem.forPath(`/${lang}/overview`, lang, repository, undefined),
    )
    expect(intro[0]).toEqual(
      DocsNavigationItem.link(lang === 'ja' ? 'Docsホーム' : 'Docs home', `/${lang}`),
    )
    expect(intro[1]).toEqual(
      DocsNavigationItem.link(
        lang === 'ja' ? 'クイックスタート' : 'Quick start',
        `/${lang}/getting-started`,
      ),
    )
    for (const section of ['library', 'cli']) {
      const items = Result.unwrap(
        DocsNavigationItem.forPath(`/${lang}/${section}`, lang, repository, undefined),
      )
      expect(items[0]).toHaveProperty('href', `/${lang}/${section}`)
      expect(items[0]).not.toHaveProperty('links')
    }
  }
})

test('released mixed navigation preserves standalone links and historical groups', () => {
  const navigation = [
    { label: 'Overview', href: '/en/server/1.0.0' },
    { label: 'Historical guides', links: [{ label: 'Setup', href: '/en/server/1.0.0/setup' }] },
  ]
  const artifact = {
    navigation: Result.unwrap(
      fromRaw(ArtifactNavigation.seal, { en: navigation, ja: navigation }, 'navigation'),
    ),
  } as ServerDocsArtifact
  expect(
    Result.unwrap(
      DocsNavigationItem.forPath('/en/server/1.0.0', Lang.seal('en'), repository, artifact),
    ).flatMap(DocsNavigationItem.links),
  ).toHaveLength(2)
  expect(
    Result.unwrap(
      DocsNavigationItem.forPath('/en/server/1.0.0', Lang.seal('en'), repository, artifact),
    ).map(DocsNavigationItem.toArtifactItem),
  ).toEqual(navigation)
})

test('editor guides have a dedicated section and localized routes', () => {
  const model = RepositoryDocsModel.seal({
    sourceCommit: 'test',
    pages: [
      Result.unwrap(
        fromRaw(
          RepositoryPage.seal,
          {
            id: 'editor-overview',
            owner: 'editor',
            route: 'overview',
            kind: 'overview',
            audience: 'user',
            publication: 'public',
            searchable: true,
            canonicalLocale: 'ja',
            title: { ja: 'Editor' },
            description: { ja: '操作ガイド' },
            sources: {
              ja: {
                locale: 'ja',
                file: 'apps/docs/content/editor/overview.md',
                body: '# Editor',
              },
            },
          },
          'editor-overview',
        ),
      ),
    ],
  })
  for (const lang of Lang.all()) {
    expect(
      DocsSection.all(lang, `/${lang}/server/next`).find((section) => section.id === 'editor'),
    ).toMatchObject({ href: `/${lang}/editor` })
    expect(
      Result.unwrap(DocsNavigationItem.forPath(`/${lang}/editor/scene`, lang, model, undefined)),
    ).toEqual([DocsNavigationItem.link('Editor', `/${lang}/editor`)])
  }
})

test('fails with UnplacedRepositoryPageError when a public page is missing from navigation', () => {
  const model = RepositoryDocsModel.seal({
    sourceCommit: 'test',
    pages: [
      Result.unwrap(
        fromRaw(
          RepositoryPage.seal,
          {
            id: 'orphan-page',
            owner: 'project',
            route: 'orphan',
            kind: 'guide',
            audience: 'user',
            publication: 'public',
            searchable: true,
            canonicalLocale: 'en',
            title: { en: 'Orphan' },
            description: { en: 'Unplaced' },
            sources: {
              en: {
                locale: 'en',
                file: 'apps/docs/content/project/orphan.md',
                body: '# Orphan',
              },
            },
          },
          'orphan-page',
        ),
      ),
    ],
  })
  const result = DocsNavigationItem.forPath('/en/overview', Lang.seal('en'), model, undefined)
  expect(Result.isFailure(result)).toBe(true)
  if (Result.isFailure(result)) {
    expect(result.error.name).toBe('UnplacedRepositoryPageError')
    if (result.error.name === 'UnplacedRepositoryPageError') {
      expect(result.error.pageId).toBe('orphan-page')
    }
  }
})
