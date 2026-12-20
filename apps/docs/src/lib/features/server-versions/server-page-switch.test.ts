import { Result } from '@praha/byethrow'
import { expect, test } from 'vitest'
import {
  ArtifactNavigation,
  RepositoryDocsModel,
  type ServerDocsArtifact,
  type ServerVersionsModel,
} from '#lib/domain/model.js'
import { DocsNavigationItem, docsNavigation } from '#lib/features/docs-shell/navigation.js'
import { correspondingServerPage, selectedServerArtifact } from './server-version'

function fixture(version: string, slug: string): ServerDocsArtifact {
  return {
    release: { version },
    guides: [{ id: 'install', locale: 'ja', slug }],
    pages: [],
    references: { api: { operations: [{ id: 'getTopology' }] }, plugins: { plugins: [] } },
  } as unknown as ServerDocsArtifact
}

test('released navigation remains authoritative even for IDs unknown to the current site', () => {
  const groups = [
    { label: 'Historical guides', links: [{ label: 'Old guide', href: '/ja/server/1.0.0/old' }] },
  ]
  const artifact = {
    ...fixture('1.0.0', 'server/setup'),
    navigation: Result.unwrap(ArtifactNavigation.fromRaw({ en: groups, ja: groups }, 'navigation')),
  } as unknown as ServerDocsArtifact
  expect(
    Result.unwrap(
      docsNavigation(
        '/ja/server/1.0.0',
        'ja',
        RepositoryDocsModel.seal({ sourceCommit: 'test', pages: [] }),
        artifact,
      ),
    ).map(DocsNavigationItem.toArtifactItem),
  ).toEqual(groups)
})

test('switching follows guide identity across route changes and falls back for removed pages', () => {
  const current = fixture('next', 'server/install')
  const target = fixture('1.0.0', 'server/setup')
  expect(correspondingServerPage('/ja/server/next/guides/install', 'ja', current, target)).toBe(
    '/ja/server/1.0.0/guides/setup',
  )
  expect(correspondingServerPage('/ja/server/next/api/getTopology', 'ja', current, target)).toBe(
    '/ja/server/1.0.0/api/getTopology',
  )
  expect(correspondingServerPage('/ja/server/next/api/removed', 'ja', current, target)).toBe(
    '/ja/server/1.0.0',
  )
})

test('beta is the public entry when stable is absent even if next is included', () => {
  const beta = fixture('1.0.0-beta.1', 'server/setup')
  const model = {
    aliases: { beta: beta.release.version, next: 'next' },
    versions: [fixture('next', 'server/setup'), beta],
  } as unknown as ServerVersionsModel
  expect(selectedServerArtifact(model)).toBe(beta)
})
