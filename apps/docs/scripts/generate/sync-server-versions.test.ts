import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempDisposable, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { Result } from '@praha/byethrow'
import { describe, expect, test } from 'vitest'
import {
  compareServerVersions,
  createVersionsModel,
  releasedArtifacts,
  ServerDocsArtifact,
} from './sync-server-versions'

function artifact(version: string, channel: 'development' | 'beta' | 'stable') {
  const content = {
    schemaVersion: 2,
    product: 'server',
    release: {
      version,
      productVersion: version === 'next' ? '0.1.0' : version,
      channel,
      tag: channel === 'development' ? null : `server-v${version}`,
      sourceCommit: 'abc123',
    },
  }

  return Result.unwrap(
    ServerDocsArtifact.fromRaw(
      {
        ...content,
        integrity: {
          algorithm: 'sha256',
          inputs: {},
          contentDigest: createHash('sha256').update(JSON.stringify(content)).digest('hex'),
        },
      },
      `test ${version}`,
    ),
  )
}

describe('Server docs versions', () => {
  test('retains older stable and beta artifacts while advancing aliases', () => {
    const model = createVersionsModel([
      artifact('0.1.0', 'stable'),
      artifact('0.2.0', 'stable'),
      artifact('0.3.0', 'stable'),
      artifact('0.4.0-beta.1', 'beta'),
      artifact('0.4.0-beta.2', 'beta'),
    ])
    expect(model.versions).toHaveLength(5)
    expect(model.aliases).toEqual({ latest: '0.3.0', beta: '0.4.0-beta.2' })
  })
  test('orders stable and beta releases semantically', () => {
    expect(compareServerVersions('0.2.0-beta.2', '0.2.0-beta.10')).toBeLessThan(0)
    expect(compareServerVersions('0.2.0-beta.10', '0.2.0')).toBeLessThan(0)
    expect(compareServerVersions('0.2.0', '0.1.9')).toBeGreaterThan(0)
  })

  test('derives moving aliases without creating editorial channels', () => {
    const model = createVersionsModel([
      artifact('0.1.6', 'stable'),
      artifact('0.2.0-beta.1', 'beta'),
      artifact('next', 'development'),
    ])
    expect(model.aliases).toEqual({ latest: '0.1.6', beta: '0.2.0-beta.1', next: 'next' })
  })

  test('reads a published artifact whose page sources name their manifest', () => {
    const content = {
      schemaVersion: 2,
      product: 'server',
      release: {
        version: '0.3.0',
        productVersion: '0.3.0',
        channel: 'stable',
        tag: 'server-v0.3.0',
        sourceCommit: 'abc123',
      },
      references: { api: {}, plugins: {} },
      guides: [],
      pages: [
        {
          id: 'server-database',
          owner: 'server',
          route: 'operations/database',
          sources: {
            en: {
              locale: 'en',
              file: 'apps/server/docs/database.md',
              manifest: 'apps/server/docs.manifest.json',
              body: '# Database',
            },
          },
        },
      ],
    }
    const parsed = Result.unwrap(
      ServerDocsArtifact.fromRaw(
        {
          ...content,
          integrity: {
            algorithm: 'sha256',
            inputs: {},
            contentDigest: createHash('sha256').update(JSON.stringify(content)).digest('hex'),
          },
        },
        'published fixture',
      ),
    )

    expect(ServerDocsArtifact.toRecord(parsed)).toMatchObject({
      pages: [{ sources: { en: { file: 'apps/server/docs/database.md' } } }],
    })
  })

  test('rejects an artifact whose contentDigest does not match its content', () => {
    const content = {
      schemaVersion: 2,
      product: 'server',
      release: {
        version: '0.3.0',
        productVersion: '0.3.0',
        channel: 'stable',
        tag: 'server-v0.3.0',
        sourceCommit: 'abc123',
      },
      references: { api: {}, plugins: {} },
      guides: [],
      pages: [],
    }

    expect(() =>
      Result.unwrap(
        ServerDocsArtifact.fromRaw(
          {
            ...content,
            integrity: {
              algorithm: 'sha256',
              inputs: {},
              contentDigest: '0'.repeat(64),
            },
          },
          'tampered fixture',
        ),
      ),
    ).toThrow('tampered fixture: content digest mismatch')
  })
})

describe('released Server docs', () => {
  test('reads every version stored on the server-docs branch', async () => {
    await using repository = await storageRepository({
      '0.3.0.json': artifact('0.3.0', 'stable'),
      '0.4.0-beta.1.json': artifact('0.4.0-beta.1', 'beta'),
    })

    const artifacts = await releasedArtifacts(repository.url)

    expect(new Set(artifacts.map(({ release }) => release.version))).toEqual(
      new Set(['0.3.0', '0.4.0-beta.1']),
    )
  })

  test('rejects a file named after another version', async () => {
    await using repository = await storageRepository({
      '0.3.1.json': artifact('0.3.0', 'stable'),
    })

    await expect(releasedArtifacts(repository.url)).rejects.toThrow(
      'release metadata does not match 0.3.1.json',
    )
  })
})

async function storageRepository(files: Record<string, ServerDocsArtifact>) {
  const directory = await mkdtempDisposable(path.join(os.tmpdir(), 'shumoku-storage-test-'))
  const git = (...args: string[]) => execFileSync('git', ['-C', directory.path, ...args])
  git('init', '--quiet', '--initial-branch=server-docs')
  for (const [name, content] of Object.entries(files)) {
    await writeFile(
      path.join(directory.path, name),
      JSON.stringify(ServerDocsArtifact.toRecord(content)),
    )
  }
  git('add', '.')
  git('config', 'user.name', 'test')
  git('config', 'user.email', 'test@example.com')
  git('config', 'commit.gpgsign', 'false')
  git('commit', '--quiet', '--message=test')

  return {
    url: `file://${directory.path}`,
    [Symbol.asyncDispose]: () => directory.remove(),
  }
}
