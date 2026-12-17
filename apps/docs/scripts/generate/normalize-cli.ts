import { writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { renderCommand } from '../../../cli/src/command.js'

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url))
const repositoryRoot = path.resolve(scriptDirectory, '../../../..')
const outputPath = path.join(repositoryRoot, 'apps/docs/references/cli.json')

const model = {
  schemaVersion: 1,
  package: { name: '@shumoku/cli' },
  commands: [renderCommand],
  source: {
    file: 'apps/cli/src/command.ts',
    url: 'https://github.com/konoe-akitoshi/shumoku/blob/main/apps/cli/src/command.ts',
  },
}

await writeFile(outputPath, `${JSON.stringify(model, null, 2)}\n`)
console.log(`[docs] generated ${path.relative(repositoryRoot, outputPath)} (1 command)`)
