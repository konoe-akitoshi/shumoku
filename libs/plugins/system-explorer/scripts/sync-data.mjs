// Copyright (C) 2026 system_explorer contributors
// SPDX-License-Identifier: AGPL-3.0-only
//
// Syncs the flow data from the canonical source (hop-common-manual's
// `explorer/examples/`) into this plugin's `data/` snapshot, then regenerates
// `src/generated-data.ts`.
//
// The bundled data is a PINNED SNAPSHOT — never hand-edit files in `data/`.
// The snapshot records its origin in `data/source.json`. Re-run this script
// after bumping the pin, and commit the result.
//
// Usage:
//   # local dev, from a checked-out hop-common-manual (working tree):
//   node scripts/sync-data.mjs --source /path/to/hop-common-manual
//   # pinned (does not touch the working tree; git archive of the SHA):
//   node scripts/sync-data.mjs --source /path/to/hop-common-manual --sha <sha>
//   # CI / no local checkout (clones into a temp dir):
//   node scripts/sync-data.mjs --repo git@git.svc.2iij.net:hop/hop-common-manual.git --sha <sha>
//
// Data layout contract (same as hop-common-manual's published explorer/data/):
//   <source>/explorer/examples/<sample>/topology.yaml
//   <source>/explorer/examples/<sample>/scenario/<name>.yml
// mapped to:
//   data/topology-<sample>.yaml
//   data/scenario-<sample>-<name>.yml
//
// Topologies without a scenario/ directory are synced too (view mode only;
// e.g. future lldp-exported topologies).

import { execSync } from 'node:child_process'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import os from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const pluginRoot = join(here, '..')
const dataDir = join(pluginRoot, 'data')

function fail(msg) {
  console.error(`sync-data: ${msg}`)
  process.exit(1)
}

function sh(cmd) {
  // stdio:'inherit' で execSync の戻り値 (stdout Buffer) は null になる。
  const r = execSync(cmd, { stdio: 'inherit' })
  return r ? r.toString().trim() : ''
}

function shOut(cmd) {
  // stdout を取得したい場合 (stderr はターミナルへ)
  return execSync(cmd, { stdio: ['ignore', 'pipe', 'inherit'] })
    .toString()
    .trim()
}

// ---- args -----------------------------------------------------------------

const args = process.argv.slice(2)
let sourcePath = null
let repoUrl = null
let sha = null
for (let i = 0; i < args.length; i++) {
  const a = args[i]
  if (a === '--source') sourcePath = args[++i]
  else if (a === '--repo') repoUrl = args[++i]
  else if (a === '--sha') sha = args[++i]
  else fail(`unknown argument '${a}' (expected --source / --repo / --sha)`)
}
if (!sourcePath && !repoUrl) fail('one of --source <path> or --repo <url> is required')
if (sourcePath && repoUrl) fail('--source and --repo are mutually exclusive')

// ---- materialize <source>/explorer/examples --------------------------------

const tempDirs = []
let examplesDir

if (sourcePath) {
  if (sha) {
    // git archive: no working-tree mutation.
    const out = join(os.tmpdir(), `shumoku-sync-${Date.now()}`)
    mkdirSync(out, { recursive: true })
    tempDirs.push(out)
    try {
      sh(`git -C "${sourcePath}" archive "${sha}" explorer/examples | tar -x -C "${out}"`)
    } catch {
      fail(`could not git-archive "${sha}" from ${sourcePath} (is the SHA reachable?)`)
    }
    examplesDir = join(out, 'explorer/examples')
    if (!existsSync(examplesDir)) fail(`git-archive produced no explorer/examples/ at ${sha}`)
  } else {
    if (!existsSync(join(sourcePath, 'explorer/examples'))) {
      fail(`${sourcePath} has no explorer/examples/ (expected a hop-common-manual checkout)`)
    }
    examplesDir = join(sourcePath, 'explorer/examples')
  }
} else {
  const out = join(os.tmpdir(), `shumoku-clone-${Date.now()}`)
  tempDirs.push(out)
  sh(`git clone --quiet "${repoUrl}" "${out}"`)
  if (!sha) sha = shOut(`git -C "${out}" rev-parse HEAD`)
  sh(`git -C "${out}" checkout --quiet "${sha}"`)
  examplesDir = join(out, 'explorer/examples')
  if (!existsSync(examplesDir)) fail(`cloned repo has no explorer/examples/ at ${sha}`)
}

// ---- copy into data/ with the plugin naming convention ---------------------

rmSync(dataDir, { recursive: true, force: true })
mkdirSync(dataDir, { recursive: true })

let nTopo = 0
let nScen = 0
for (const dir of readdirSync(examplesDir).sort()) {
  const sampleDir = join(examplesDir, dir)
  if (!statSync(sampleDir).isDirectory() || dir === 'shared') continue
  const topo = join(sampleDir, 'topology.yaml')
  if (!existsSync(topo)) fail(`sample '${dir}' has no topology.yaml`)
  copyFileSync(topo, join(dataDir, `topology-${dir}.yaml`))
  nTopo++
  const scenDir = join(sampleDir, 'scenario')
  if (!existsSync(scenDir)) continue // view-mode-only sample (e.g. lldp export)
  for (const f of readdirSync(scenDir).sort()) {
    if (!/\.(ya?ml)$/.test(f)) continue
    copyFileSync(
      join(scenDir, f),
      join(dataDir, `scenario-${dir}-${f.replace(/\.(ya?ml)$/, '')}.yml`),
    )
    nScen++
  }
}
if (nTopo === 0) fail('no samples found under explorer/examples/')

writeFileSync(
  join(dataDir, 'source.json'),
  `${JSON.stringify(
    {
      repo: repoUrl ?? 'hop-common-manual (local checkout)',
      sha: sha ?? '(working tree, not pinned)',
      syncedAt: new Date().toISOString(),
    },
    null,
    2,
  )}\n`,
)

// ---- regenerate the inlined TS module ---------------------------------------

execSync('node scripts/gen-data.mjs', { cwd: pluginRoot, stdio: 'inherit' })

console.log(
  `sync-data: ${nTopo} topologies, ${nScen} scenarios -> data/ (sha=${sha ?? 'worktree'})`,
)

for (const d of tempDirs) rmSync(d, { recursive: true, force: true })
