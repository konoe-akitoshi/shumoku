import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// Run after `vp run -t @shumoku/docs#references`: fails when the regenerated references differ
// from the commit, so a change to the code they describe has to commit them too.
const docsRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const result = spawnSync('git', ['status', '--porcelain', '--', 'references'], {
  cwd: docsRoot,
  encoding: 'utf8',
})
if (result.status !== 0) throw new Error(`git status failed: ${result.stderr}`)
if (result.stdout.trim() !== '') {
  console.error(result.stdout)
  console.error(
    '[docs] apps/docs/references/ is out of date. Run `pnpm run docs:generate` and commit the result.',
  )
  process.exit(1)
}
console.log('[docs] references are up to date')
