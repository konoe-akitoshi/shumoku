import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Result } from '@praha/byethrow'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { loadRepositoryPages } from './repository-sources'

let root: string

async function write(file: string, contents: string): Promise<void> {
  await mkdir(path.dirname(path.join(root, file)), { recursive: true })
  await writeFile(path.join(root, file), contents)
}

async function writeManifest(documents: unknown[]): Promise<void> {
  await write('apps/docs/docs.manifest.json', JSON.stringify({ schemaVersion: 2, documents }))
}

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'repository-sources-'))
  await writeManifest([])
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

test('reads content frontmatter, takes the owner from the directory and skips guides', async () => {
  await write(
    'apps/docs/content/editor/scene.md',
    '---\nid: editor-scene\nroute: scene\nlocale: ja\ntitle: Scene\ndescription: 平面図\nsearchable: false\n---\n# Scene\n',
  )
  await write('apps/docs/content/server/guides/setup.guide.en.md', '---\nid: setup\n---\n')

  expect(Result.unwrap(await loadRepositoryPages(root))).toEqual([
    {
      id: 'editor-scene',
      owner: 'editor',
      route: 'scene',
      kind: 'guide',
      audience: 'user',
      publication: 'public',
      searchable: false,
      canonicalLocale: 'ja',
      title: { ja: 'Scene' },
      description: { ja: '平面図' },
      sources: {
        ja: { locale: 'ja', file: 'apps/docs/content/editor/scene.md', body: '# Scene\n' },
      },
    },
  ])
})

test('merges a manifest document and a content document of the same id by locale', async () => {
  await write('README.md', '# Shumoku\n')
  await writeManifest([
    {
      id: 'project-overview',
      owner: 'project',
      source: 'README.md',
      route: 'overview',
      locale: 'en',
      title: 'Shumoku',
      description: 'Overview',
    },
  ])
  await write(
    'apps/docs/content/project/overview.ja.md',
    '---\nid: project-overview\nroute: overview\nlocale: ja\ncanonicalLocale: en\ntitle: Shumoku\ndescription: 概要\n---\n# Shumoku\n',
  )

  const [page] = Result.unwrap(await loadRepositoryPages(root))
  expect(Object.keys(page?.sources ?? {})).toEqual(['en', 'ja'])
  expect(page?.sources.en?.file).toBe('README.md')
})

test('rejects two documents on one route with DocumentError', async () => {
  const document = (id: string) =>
    `---\nid: ${id}\nroute: scene\nlocale: ja\ntitle: Scene\ndescription: 平面図\n---\n`
  await write('apps/docs/content/editor/a.md', document('editor-a'))
  await write('apps/docs/content/editor/b.md', document('editor-b'))

  const result = await loadRepositoryPages(root)
  expect(Result.isFailure(result)).toBe(true)
  if (Result.isFailure(result)) {
    expect(result.error.name).toBe('DocumentError')
    expect(result.error.message).toContain('duplicate route editor/scene')
  }
})

test('rejects documents without frontmatter with DocumentError', async () => {
  await write('apps/docs/content/editor/no-frontmatter.md', '# Missing frontmatter\n')

  const result = await loadRepositoryPages(root)
  expect(Result.isFailure(result)).toBe(true)
  if (Result.isFailure(result)) {
    expect(result.error.name).toBe('DocumentError')
  }
})

test('names the file and the field when a declaration field is blank', async () => {
  await write(
    'apps/docs/content/editor/blank-route.md',
    '---\nid: editor-blank\nroute: ///\nlocale: ja\ntitle: Scene\ndescription: 平面図\n---\n',
  )

  const result = await loadRepositoryPages(root)
  expect(Result.isFailure(result)).toBe(true)
  if (Result.isFailure(result)) {
    expect(result.error.name).toBe('SchemaParseError')
    expect(result.error.message).toContain('apps/docs/content/editor/blank-route.md')
    expect(result.error.message).toContain('at route')
  }
})

test('rejects locales of one page whose metadata or language clash', async () => {
  const document = (locale: string, audience: string) =>
    `---\nid: editor-scene\nroute: scene\nlocale: ${locale}\ncanonicalLocale: ja\naudience: ${audience}\ntitle: Scene\ndescription: 平面図\n---\n`
  await write('apps/docs/content/editor/scene.ja.md', document('ja', 'user'))
  await write('apps/docs/content/editor/scene.md', document('en', 'developer'))
  expect(Result.unwrapError(await loadRepositoryPages(root)).message).toBe(
    'apps/docs/content/editor/scene.md: owner, route and metadata must match apps/docs/content/editor/scene.ja.md',
  )

  await write('apps/docs/content/editor/scene.md', document('ja', 'user'))
  expect(Result.unwrapError(await loadRepositoryPages(root)).message).toContain(
    'duplicate ja source for editor-scene',
  )
})
