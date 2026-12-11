import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import manifest from '../package.json'

// mise.toml chooses the toolchain versions, and mise.lock records the exact version each resolves
// to. Other files name the same versions and must follow mise.lock:
// - pnpm reads `packageManager`: when it names another version, pnpm downloads that version and
//   runs it instead of the one mise installed, without an error.
// - The Server's Dockerfile installs the tools itself.
// - Cloudflare Pages builds the Docs on the Node.js version in `.node-version`.

function read(path: string): string {
  return readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
}

/** The exact version mise.lock resolves each tool to. */
function lockedVersions(): Record<string, string> {
  return Object.fromEntries(
    [...read('mise.lock').matchAll(/^\[\[tools\.([\w-]+)\]\]\nversion = "([^"]+)"/gm)].map(
      ([, name, version]) => [name, version],
    ),
  )
}

interface NamedVersion {
  tool: string
  version: string
  line: string
}

/** Each tool version the Server's Dockerfile names: base images and global npm installs. */
function dockerfileVersions(): NamedVersion[] {
  const text = read('apps/server/Dockerfile')
  const images = [...text.matchAll(/^FROM (node|oven\/bun):(\d+\.\d+\.\d+)/gm)].map(
    ([line, image, version]) => ({
      tool: image === 'node' ? 'node' : 'bun',
      version: version ?? '',
      line,
    }),
  )
  const installs = [...text.matchAll(/^RUN npm install -g (.+)$/gm)].flatMap(([line, specs]) =>
    (specs ?? '').split(/\s+/).map((spec) => {
      const [tool = '', version = ''] = spec.split('@')
      return { tool, version, line }
    }),
  )
  return [...images, ...installs]
}

test('packageManager names the pnpm version in mise.lock', () => {
  expect(manifest.packageManager).toBe(`pnpm@${lockedVersions()['pnpm']}`)
})

test('.node-version names the Node.js version in mise.lock', () => {
  expect(read('.node-version').trim()).toBe(lockedVersions()['node'])
})

test("the Server's Dockerfile names the versions in mise.lock", () => {
  const locked = lockedVersions()
  const named = dockerfileVersions()
  expect(named.map(({ tool }) => tool)).toEqual(expect.arrayContaining(['node', 'pnpm']))
  for (const { tool, version, line } of named) {
    expect({ line, version }).toEqual({ line, version: locked[tool] })
  }
})
