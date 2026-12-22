import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempDisposable, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { expect, test } from 'vitest'

const SCRIPT = path.join(import.meta.dirname, 'publish-server-docs.sh')

test('adds a version and keeps the published ones', async () => {
  await using storage = await storageBranch()

  expect((await storage.publish('0.3.1', '{"new":true}')).status).toBe(0)

  expect(storage.read('0.3.0')).toBe('{}')
  expect(storage.read('0.3.1')).toBe('{"new":true}')
})

test('succeeds without a commit when the same documentation is already published', async () => {
  await using storage = await storageBranch()
  const before = storage.head()

  expect((await storage.publish('0.3.0', '{}')).status).toBe(0)

  expect(storage.head()).toBe(before)
})

test('refuses to replace published documentation', async () => {
  await using storage = await storageBranch()

  const result = await storage.publish('0.3.0', '{"changed":true}')

  expect(result.status).not.toBe(0)
  expect(result.stderr).toContain('Refusing to replace the published documentation of 0.3.0')
  expect(storage.read('0.3.0')).toBe('{}')
})

/** A bare repository whose `server-docs` branch holds `0.3.0.json` with the content `{}`. */
async function storageBranch() {
  const directory = await mkdtempDisposable(path.join(os.tmpdir(), 'shumoku-publish-test-'))
  const work = path.join(directory.path, 'work')
  const bare = path.join(directory.path, 'storage.git')
  const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' })

  git('init', '--quiet', '--initial-branch=server-docs', work)
  git('-C', work, 'config', 'user.name', 'test')
  git('-C', work, 'config', 'user.email', 'test@example.com')
  git('-C', work, 'config', 'commit.gpgsign', 'false')
  await writeFile(path.join(work, '0.3.0.json'), '{}')
  git('-C', work, 'add', '.')
  git('-C', work, 'commit', '--quiet', '--message=test')
  git('clone', '--quiet', '--bare', work, bare)

  return {
    async publish(version: string, content: string) {
      const artifact = path.join(directory.path, 'artifact.json')
      await writeFile(artifact, content)

      return spawnSync('bash', [SCRIPT, artifact, version, `file://${bare}`], { encoding: 'utf8' })
    },
    read: (version: string) => git('-C', bare, 'show', `server-docs:${version}.json`),
    head: () => git('-C', bare, 'rev-parse', 'server-docs'),
    [Symbol.asyncDispose]: () => directory.remove(),
  }
}
