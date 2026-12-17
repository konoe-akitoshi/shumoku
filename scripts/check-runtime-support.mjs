// Runs the published packages on the Node.js running this script: the entry points of the packed
// @shumoku/renderer (`pack/`, after `build:publish`) and every output format of the built CLI.
// CI runs it on the oldest Node.js the packages' `engines` accept and on the active LTS.
// Plain JavaScript, so that it runs on that Node.js without a build step.

import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const pack = join(root, 'libs/@shumoku/renderer/pack')
const cli = join(root, 'apps/cli/dist/shumoku.js')
const example = join(root, 'libs/@shumoku/core/examples/getting-started.yaml')

const fail = (message) => {
  throw new Error(`${process.version}: ${message}`)
}

const manifest = JSON.parse(readFileSync(join(pack, 'package.json'), 'utf8'))
const entry = (name) => {
  const target = manifest.exports[name]
  const file = typeof target === 'string' ? target : (target.import ?? target.default)
  return import(pathToFileURL(join(pack, file)).href)
}

const staticEntry = await entry('./static')
const htmlEntry = await entry('./html')
// The ids of core, which the root entry exports to the Svelte components and Nano ID draws.
const ids = await import(pathToFileURL(join(pack, 'dist/core/ids.js')).href)

const model = staticEntry.readNetworkModel(readFileSync(example, 'utf8'))
if (!staticEntry.renderNetworkSvg(model).includes('<svg')) fail('renderNetworkSvg drew no SVG')
if (!htmlEntry.renderHtml(model).includes('<svg')) fail('renderHtml drew no SVG')
if (!/^node-[\w-]+$/.test(ids.newId('node'))) fail('newId made no id')

const out = mkdtempSync(join(tmpdir(), 'shumoku-runtime-'))
try {
  for (const format of ['svg', 'png', 'html']) {
    const file = join(out, `diagram.${format}`)
    execFileSync(process.execPath, [cli, 'render', example, '-o', file], { stdio: 'pipe' })
    if (statSync(file).size === 0) fail(`the CLI wrote an empty ${format}`)
  }
} finally {
  rmSync(out, { recursive: true, force: true })
}

console.log(`${process.version}: the renderer's entry points and the CLI run`)
