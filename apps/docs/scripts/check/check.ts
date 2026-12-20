import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { access, readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { type NetworkModel, readNetworkModel } from '@shumoku/core'
import { renderNetworkSvg } from '@shumoku/renderer/static'

interface GeneratedSource {
  id: string
  source: string
  inputs?: readonly string[]
  generated: string
}

const generatedSources: readonly GeneratedSource[] = [
  {
    id: 'core-api',
    source: 'libs/@shumoku/renderer/src/static.ts',
    generated: 'apps/docs/references/core.json',
  },
  {
    id: 'server-api',
    source: 'apps/server/api/openapi.json',
    generated: 'apps/docs/references/server.json',
  },
  {
    id: 'cli',
    source: 'apps/cli/src/command.ts',
    generated: 'apps/docs/references/cli.json',
  },
  {
    id: 'yaml-schema',
    source: 'libs/@shumoku/core/src/input/model.ts',
    inputs: ['libs/@shumoku/core/examples/getting-started.yaml'],
    generated: 'apps/docs/references/yaml.json',
  },
  {
    id: 'server-guide-index',
    source: 'apps/docs/content/server',
    generated: 'apps/docs/.generated/server-guide-index.json',
  },
  {
    id: 'plugins',
    source: 'libs/plugins',
    inputs: ['apps/server/api/src/plugins/manual-plugin.ts'],
    generated: 'apps/docs/references/plugins.json',
  },
  {
    id: 'server-release-artifact',
    source: 'apps/server/package.json',
    inputs: [
      'apps/docs/references/server.json',
      'apps/docs/references/plugins.json',
      'apps/docs/.generated/server-guide-index.json',
      'apps/docs/content/server',
      'apps/docs/docs.manifest.json',
    ],
    generated: 'apps/docs/.generated/server-artifact.json',
  },
  {
    id: 'server-versions',
    source: 'apps/docs/.generated/server-artifact.json',
    generated: 'apps/docs/.generated/server-versions.json',
  },
]

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url))
const docsRoot = path.resolve(scriptDirectory, '../..')
const repositoryRoot = path.resolve(docsRoot, '../..')
const docsDist = path.join(repositoryRoot, 'apps/docs/dist')

async function exists(filePath: string): Promise<boolean> {
  return access(filePath).then(
    () => true,
    () => false,
  )
}

async function digest(filePath: string): Promise<string> {
  return createHash('sha256')
    .update(await readFile(filePath))
    .digest('hex')
}

async function countHtml(directory: string): Promise<number> {
  const entries = await readdir(directory, { withFileTypes: true })
  const counts = await Promise.all(
    entries.map(async (entry) => {
      const entryPath = path.join(directory, entry.name)
      if (entry.isDirectory()) return countHtml(entryPath)
      return entry.isFile() && entry.name.endsWith('.html') ? 1 : 0
    }),
  )
  return counts.reduce((sum, count) => sum + count, 0)
}

const failures: string[] = []
for (const entry of generatedSources) {
  for (const [role, relativePath] of [
    ['source', entry.source],
    ['generated', entry.generated],
  ] as const) {
    if (!(await exists(path.join(repositoryRoot, relativePath)))) {
      failures.push(`${entry.id}: missing ${role} ${relativePath}`)
    }
  }
  for (const input of entry.inputs ?? []) {
    if (!(await exists(path.join(repositoryRoot, input)))) {
      failures.push(`${entry.id}: missing input ${input}`)
    }
  }
}

if (failures.length > 0) throw new Error(failures.join('\n'))

const before = new Map<string, string>()
for (const entry of generatedSources) {
  before.set(entry.generated, await digest(path.join(repositoryRoot, entry.generated)))
}

for (const script of ['generate:references', 'generate']) {
  const generation = spawnSync('pnpm', ['run', script], {
    cwd: docsRoot,
    stdio: 'inherit',
    // pnpm is a .cmd shim on Windows, which only a shell runs.
    shell: process.platform === 'win32',
  })
  if (generation.status !== 0) throw new Error(`Second documentation generation failed (${script})`)
}

for (const entry of generatedSources) {
  const after = await digest(path.join(repositoryRoot, entry.generated))
  if (before.get(entry.generated) !== after) {
    failures.push(`${entry.id}: generation is not deterministic (${entry.generated})`)
  }
}

const examplePath = path.join(repositoryRoot, 'libs/@shumoku/core/examples/getting-started.yaml')
let exampleModel: NetworkModel | undefined
try {
  exampleModel = readNetworkModel(await readFile(examplePath, 'utf8'))
} catch (error) {
  failures.push(`getting-started example failed to read: ${String(error)}`)
}
if (exampleModel) {
  const svg = renderNetworkSvg(exampleModel)
  if (!svg.includes('<svg') || !svg.includes('data-id="router"')) {
    failures.push('getting-started example did not render the expected SVG')
  }
}

const htmlCount = await countHtml(docsDist)
if (htmlCount === 0) failures.push('No HTML pages were generated in apps/docs/dist')

if (failures.length > 0) throw new Error(failures.join('\n'))
console.log(
  `[docs] check passed (${generatedSources.length} sources, ${htmlCount} pages, executable example, deterministic generation)`,
)
