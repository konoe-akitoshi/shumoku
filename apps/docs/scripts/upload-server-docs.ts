import { spawnSync } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { Result } from '@praha/byethrow'
import * as v from 'valibot'
import { parseModel } from '../src/lib/domain/model'

const RELEASE_ASSETS_SCHEMA = v.object({
  assets: v.array(v.object({ name: v.string() })),
})

const [tag, file] = process.argv.slice(2)
if (!tag || !file) throw new Error('Usage: upload-server-docs.ts <tag> <artifact>')

function gh(args: string[]) {
  const result = spawnSync('gh', args, { encoding: 'utf8' })
  if (result.status !== 0) throw new Error(`GitHub release operation failed: ${result.stderr}`)

  return result.stdout
}

const name = path.basename(file)
const parsedRelease = parseModel(
  RELEASE_ASSETS_SCHEMA,
  JSON.parse(gh(['release', 'view', tag, '--json', 'assets'])),
  `GitHub release ${tag}`,
)
if (Result.isFailure(parsedRelease)) throw parsedRelease.error
const release = parsedRelease.value

if (!release.assets.some((asset) => asset.name === name)) {
  gh(['release', 'upload', tag, file])
} else {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'shumoku-docs-upload-'))
  try {
    gh(['release', 'download', tag, '--pattern', name, '--dir', directory])
    const [existing, proposed] = await Promise.all([
      readFile(path.join(directory, name)),
      readFile(file),
    ])
    if (!existing.equals(proposed)) {
      throw new Error(`${tag}: refusing to overwrite different documentation`)
    }
    console.log(`${tag}: identical documentation already published`)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}
