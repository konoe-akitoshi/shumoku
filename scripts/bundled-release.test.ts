import { describe, expect, test } from 'vitest'
import { changesetReleases, unreleasedBundles, type WorkspacePackage } from './bundled-release'

const pkg = (
  name: string,
  dir: string,
  options: Partial<Omit<WorkspacePackage, 'name' | 'dir'>> = {},
): WorkspacePackage => ({
  name,
  dir,
  private: false,
  dependencies: [],
  devDependencies: [],
  ...options,
})

// The shape of the workspace: the renderer carries core; the CLI carries the renderer, the PNG
// renderer and, through them, core; the Server is private and carries nothing to npm.
const packages = [
  pkg('@shumoku/core', 'libs/@shumoku/core', { private: true }),
  pkg('@shumoku/renderer', 'libs/@shumoku/renderer', { devDependencies: ['@shumoku/core'] }),
  pkg('@shumoku/renderer-png', 'libs/@shumoku/renderer-png', {
    private: true,
    dependencies: ['@shumoku/renderer'],
  }),
  pkg('@shumoku/cli', 'apps/cli', {
    devDependencies: ['@shumoku/renderer', '@shumoku/renderer-png'],
  }),
  pkg('@shumoku/server-api', 'apps/server/api', {
    private: true,
    dependencies: ['@shumoku/core'],
  }),
]

describe('unreleasedBundles', () => {
  test('a change to core needs the renderer and the CLI released', () => {
    expect(unreleasedBundles(packages, ['libs/@shumoku/core/src/index.ts'], [])).toEqual([
      '@shumoku/renderer carries @shumoku/core',
      '@shumoku/cli carries @shumoku/core',
    ])
  })

  test('a changeset releasing one of them leaves the other', () => {
    expect(
      unreleasedBundles(packages, ['libs/@shumoku/core/src/index.ts'], [['@shumoku/renderer']]),
    ).toEqual(['@shumoku/cli carries @shumoku/core'])
  })

  test('a private package reached through a dependency counts', () => {
    expect(
      unreleasedBundles(
        packages,
        ['libs/@shumoku/renderer-png/src/png.ts'],
        [['@shumoku/renderer']],
      ),
    ).toEqual(['@shumoku/cli carries @shumoku/renderer-png'])
  })

  test('an empty changeset says no release is needed', () => {
    expect(unreleasedBundles(packages, ['libs/@shumoku/core/src/index.ts'], [[]])).toEqual([])
  })

  test('tests and Markdown do not change what is published', () => {
    const files = ['libs/@shumoku/core/src/drawing/draw.test.ts', 'libs/@shumoku/core/README.md']
    expect(unreleasedBundles(packages, files, [])).toEqual([])
  })

  test('a private package no published package carries needs nothing', () => {
    expect(unreleasedBundles(packages, ['apps/server/api/src/server.ts'], [])).toEqual([])
  })
})

test('changesetReleases reads the package names, and none from an empty changeset', () => {
  expect(
    changesetReleases('---\n\'@shumoku/renderer\': minor\n"@shumoku/cli": patch\n---\n\nText'),
  ).toEqual(['@shumoku/renderer', '@shumoku/cli'])
  expect(changesetReleases('---\n---\n\nText')).toEqual([])
})
