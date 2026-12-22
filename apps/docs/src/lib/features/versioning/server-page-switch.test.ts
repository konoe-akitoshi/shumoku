import { Result } from '@praha/byethrow'
import { expect, test } from 'vitest'
import { RepositoryDocsModel } from '#lib/domain/repository.ts'
import {
  ArtifactNavigation,
  ServerDocsArtifact,
  ServerVersionsModel,
} from '#lib/domain/server-docs.ts'
import { Lang } from '#lib/domain/site.ts'
import { DocsNavigationItem } from '#lib/features/navigation/navigation.ts'
import { fromRaw } from '#lib/shared/testing-utils.ts'

const JA = Lang.seal('ja')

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
    navigation: Result.unwrap(
      fromRaw(ArtifactNavigation.seal, { en: groups, ja: groups }, 'navigation'),
    ),
  } as unknown as ServerDocsArtifact
  expect(
    Result.unwrap(
      DocsNavigationItem.forPath(
        '/ja/server/1.0.0',
        JA,
        RepositoryDocsModel.seal({ sourceCommit: 'test', pages: [] }),
        artifact,
      ),
    ).map(DocsNavigationItem.toArtifactItem),
  ).toEqual(groups)
})

test('switching follows guide identity across route changes and falls back for removed pages', () => {
  const current = fixture('next', 'server/install')
  const target = fixture('1.0.0', 'server/setup')
  expect(
    ServerDocsArtifact.correspondingPath(current, target, JA, '/ja/server/next/guides/install'),
  ).toBe('/ja/server/1.0.0/guides/setup')
  expect(
    ServerDocsArtifact.correspondingPath(current, target, JA, '/ja/server/next/api/getTopology'),
  ).toBe('/ja/server/1.0.0/api/getTopology')
  expect(
    ServerDocsArtifact.correspondingPath(current, target, JA, '/ja/server/next/api/removed'),
  ).toBe('/ja/server/1.0.0')
})

test('beta is the public entry when stable is absent even if next is included', () => {
  const beta = fixture('1.0.0-beta.1', 'server/setup')
  const model = {
    aliases: { beta: beta.release.version, next: 'next' },
    versions: [fixture('next', 'server/setup'), beta],
  } as unknown as ServerVersionsModel
  expect(ServerVersionsModel.selected(model)).toBe(beta)
})
