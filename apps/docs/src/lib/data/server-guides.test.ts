import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { sha256 } from './files'
import { loadServerGuides } from './server-guides'

const BODY = '# 手順\n'

let root: string

async function writeGuide(
  name: string,
  { locale, body, extra = [] }: { locale: string; body: string; extra?: string[] },
): Promise<void> {
  const directory = path.join(root, 'apps/docs/content/server/guides')
  const frontmatter = [
    'id: setup',
    `title: Setup ${locale}`,
    'description: How to set up',
    `locale: ${locale}`,
    'canonicalLocale: ja',
    'slug: server/setup',
    'status: stable',
    'audience: user',
    'owner: server',
    ...extra,
  ]
  await mkdir(directory, { recursive: true })
  await writeFile(path.join(directory, name), ['---', ...frontmatter, '---', body].join('\n'))
}

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'server-guides-'))
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

test('reads lists and gives every translation the digest of its canonical guide', async () => {
  const canonicalDigest = sha256(BODY)
  await writeGuide('setup.guide.ja.md', {
    locale: 'ja',
    body: BODY,
    extra: ['related:', '  - upgrade', '  - backup'],
  })
  await writeGuide('setup.guide.en.md', {
    locale: 'en',
    body: '# Steps\n',
    extra: [`canonicalDigest: ${canonicalDigest}`],
  })

  expect(await loadServerGuides(root)).toMatchObject([
    { locale: 'en', body: '# Steps\n', related: [], canonicalDigest },
    { locale: 'ja', body: BODY, related: ['upgrade', 'backup'], canonicalDigest },
  ])
})

test('rejects a stale translation with the digest to set', async () => {
  await writeGuide('setup.guide.ja.md', { locale: 'ja', body: BODY })
  await writeGuide('setup.guide.en.md', {
    locale: 'en',
    body: '# Steps\n',
    extra: ['canonicalDigest: old'],
  })

  await expect(loadServerGuides(root)).rejects.toThrow(
    `apps/docs/content/server/guides/setup.guide.en.md: translation is stale; set canonicalDigest to ${sha256(BODY)} after review`,
  )
})

test('rejects a guide without its canonical language', async () => {
  await writeGuide('setup.guide.en.md', { locale: 'en', body: '# Steps\n' })

  await expect(loadServerGuides(root)).rejects.toThrow('missing canonical ja guide')
})

test('rejects two files for one language', async () => {
  await writeGuide('setup.guide.ja.md', { locale: 'ja', body: BODY })
  await writeGuide('again.guide.ja.md', { locale: 'ja', body: BODY })

  await expect(loadServerGuides(root)).rejects.toThrow('duplicate ja guide for setup')
})

test('rejects a list under a key that has a value', async () => {
  await writeGuide('setup.guide.ja.md', {
    locale: 'ja',
    body: BODY,
    extra: ['related: upgrade', '  - backup'],
  })

  await expect(loadServerGuides(root)).rejects.toThrow('unsupported frontmatter: related: upgrade')
})

test('rejects a long list with an empty item without backtracking', async () => {
  await writeGuide('setup.guide.ja.md', {
    locale: 'ja',
    body: BODY,
    extra: ['related:', ...Array.from({ length: 40 }, () => ' -  a'), ' - '],
  })

  await expect(loadServerGuides(root)).rejects.toThrow('unsupported frontmatter: related:')
})
