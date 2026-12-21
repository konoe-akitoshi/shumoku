import { access, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Result } from '@praha/byethrow'
import { ServerVersionsModel } from '../../src/lib/domain/model'
import { SearchIndexPath } from '../../src/lib/features/search/search'
import { fixtureVersions } from '../generate/sync-server-versions'

// Checks a site built with `SHUMOKU_DOCS_SERVER_RELEASES=fixtures`, which `docs:check` builds and
// checks first in CI: the version switch and per-version search indexes across fixture versions
// (internal links are enforced by SvelteKit's prerenderer during `vite build`).
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..')
const docs = path.join(root, 'apps/docs')
const modelPath = path.join(docs, '.generated/server-versions.json')
const parsedModel = ServerVersionsModel.fromRaw(
  JSON.parse(await readFile(modelPath, 'utf8')),
  modelPath,
)
if (Result.isFailure(parsedModel)) throw parsedModel.error

const built = parsedModel.value.versions.map((artifact) => artifact.release.version)
if (!fixtureVersions.every((version) => built.includes(version))) {
  throw new Error(
    'The site was not built with the fixture versions. Run `SHUMOKU_DOCS_SERVER_RELEASES=fixtures pnpm run docs:check` first.',
  )
}

for (const lang of ['en', 'ja']) {
  for (const version of fixtureVersions) {
    const index = path.join(docs, 'dist', SearchIndexPath.forScope(lang, version))
    const exists = await access(index).then(
      () => true,
      () => false,
    )
    if (!exists) throw new Error(`${version}: missing ${lang} search index`)
  }
}
const apiPage = await readFile(path.join(docs, 'dist/ja/server/0.0.1/api.html'), 'utf8')
if (!apiPage.includes('href="/ja/server/0.0.2/api"')) {
  throw new Error('Version switch lost API page')
}
console.log('[docs] Multiple-version build, search indexes, and version switch passed')
