import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, test, vi } from 'vitest'

// Reading the real content needs `.generated/`, which a test run does not write.
vi.mock('#lib/server/content.ts', () => ({
  repositoryDocs: undefined,
  serverVersions: undefined,
  coreReference: undefined,
  cliReference: undefined,
  yamlReference: undefined,
}))

const serverDir = path.dirname(fileURLToPath(import.meta.url))
const routesDir = path.resolve(serverDir, '../../routes')
const pagesFile = path.join(serverDir, 'pages.ts')

async function collectFiles(directory: string, filename: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true })
  const nested = await Promise.all(
    entries.map(async (entry) => {
      const entryPath = path.join(directory, entry.name)
      if (entry.isDirectory()) return collectFiles(entryPath, filename)
      return entry.isFile() && entry.name === filename ? [entryPath] : []
    }),
  )
  return nested.flat().sort()
}

describe('pages.ts source registration', () => {
  test('every +page.server.ts route has a colocated source.ts', async () => {
    const serverRoutes = await collectFiles(routesDir, '+page.server.ts')
    const sourceFiles = new Set(await collectFiles(routesDir, 'source.ts'))
    const missing = serverRoutes
      .map((routeFile) => path.join(path.dirname(routeFile), 'source.ts'))
      .filter((expected) => !sourceFiles.has(expected))
      .map((file) => path.relative(routesDir, file))
    assert.deepEqual(missing, [], `Routes missing colocated source.ts: ${missing.join(', ')}`)
  })

  test('every route source.ts is statically imported by name and listed in pages.ts', async () => {
    const diskSources = (await collectFiles(routesDir, 'source.ts')).map((file) =>
      path.relative(routesDir, file).split(path.sep).join('/'),
    )
    const contents = await readFile(pagesFile, 'utf8')
    assert.equal(
      /^import \* as /m.test(contents),
      false,
      'pages.ts must use named imports for PageSource values rather than namespace imports',
    )
    const imports = Array.from(
      contents.matchAll(/^import \{ (\w+) \} from '\.\.\/\.\.\/routes\/(.+)\/source'$/gm),
    ).map((match) => ({
      name: match[1] ?? '',
      relative: `${match[2] ?? ''}/source.ts`,
    }))
    const importedPaths = imports.map(({ relative }) => relative).sort()
    assert.deepEqual(importedPaths, diskSources)

    const arrayMatch = contents.match(/const sources:[^=]+=\s*\[([\s\S]*?)\]/)
    assert.ok(arrayMatch?.[1], 'pages.ts must define a static `sources` array')
    const listedNames = new Set(
      Array.from(arrayMatch[1].matchAll(/(\w+)\.dyn<PageSource>\(/g)).map(
        (match) => match[1] ?? '',
      ),
    )
    const unlisted = imports.map(({ name }) => name).filter((name) => !listedNames.has(name))
    assert.deepEqual(
      unlisted,
      [],
      `Imported sources missing from sources array: ${unlisted.join(', ')}`,
    )
  })
})

// A cycle between the sources and the modules they use works or fails by which file loads first.
describe('a route source.ts loads before any other module', async () => {
  const sources = await collectFiles(routesDir, 'source.ts')

  test.each(sources.map((file) => path.relative(routesDir, file)))('%s', async (file) => {
    vi.resetModules()
    await import(path.join(routesDir, file))
  })
})
