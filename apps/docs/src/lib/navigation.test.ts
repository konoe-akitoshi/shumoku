import { expect, test } from 'vitest'
import {
  ArtifactNavigation,
  RepositoryDocsModel,
  RepositoryPage,
  type ServerDocsArtifact,
} from './docs-model'
import { DocsNavigationItem, docsNavigation, docsSections } from './navigation'

const repository = RepositoryDocsModel.seal({ sourceCommit: 'test', pages: [] })

test('intro and product pages are standalone entries, not artificial groups', () => {
  for (const lang of ['en', 'ja'] as const) {
    expect(docsSections(lang, `/${lang}/server/next`)[0]?.label).toBe(
      lang === 'ja' ? 'はじめに' : 'Start here',
    )
    const intro = docsNavigation(`/${lang}/overview`, lang, repository)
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
      const items = docsNavigation(`/${lang}/${section}`, lang, repository)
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
    navigation: ArtifactNavigation.fromRaw({ en: navigation, ja: navigation }, 'navigation'),
  } as ServerDocsArtifact
  expect(
    docsNavigation('/en/server/1.0.0', 'en', repository, artifact).flatMap(
      DocsNavigationItem.links,
    ),
  ).toHaveLength(2)
  expect(
    docsNavigation('/en/server/1.0.0', 'en', repository, artifact).map(
      DocsNavigationItem.toArtifactItem,
    ),
  ).toEqual(navigation)
})

test('editor guides have a dedicated section and localized routes', () => {
  const model = RepositoryDocsModel.seal({
    sourceCommit: 'test',
    pages: [
      RepositoryPage.fromRaw(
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
    ],
  })
  for (const lang of ['en', 'ja'] as const) {
    expect(
      docsSections(lang, `/${lang}/server/next`).find((section) => section.id === 'editor'),
    ).toMatchObject({ href: `/${lang}/editor` })
    expect(docsNavigation(`/${lang}/editor/scene`, lang, model)).toEqual([
      DocsNavigationItem.link('Editor', `/${lang}/editor`),
    ])
  }
})
