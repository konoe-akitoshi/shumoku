import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import manifest from '../package.json'

// mise.toml is the one place the toolchain versions are chosen. pnpm also reads `packageManager`:
// when it names another version, pnpm downloads that version and runs it instead of the one mise
// installed, without an error. Keep the two equal.

/** `[tools]` entries of mise.toml whose value is a plain version string. */
function miseTools(): Record<string, string> {
  const text = readFileSync(new URL('../mise.toml', import.meta.url), 'utf8')
  const section = text.split(/^\[tools\]$/m)[1]?.split(/^\[/m)[0] ?? ''
  const tools: Record<string, string> = {}
  for (const match of section.matchAll(/^([\w:@/.-]+)\s*=\s*"([^"]+)"/gm)) {
    const [, name, version] = match
    if (name && version) tools[name] = version
  }
  return tools
}

test('packageManager names the pnpm version in mise.toml', () => {
  expect(manifest.packageManager).toBe(`pnpm@${miseTools()['pnpm']}`)
})
