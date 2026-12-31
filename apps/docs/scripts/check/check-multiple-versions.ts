import { access, glob, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { fixtureVersions } from '../generate/sync-server-versions'

// Checks a site built with `SHUMOKU_DOCS_SERVER_RELEASES=fixtures`, which `docs:check` builds and
// checks first in CI: the version switch, the Pagefind filters and the internal links across the
// fixture versions.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..')
const docs = path.join(root, 'apps/docs')
const model = JSON.parse(await readFile(path.join(docs, '.generated/server-versions.json'), 'utf8'))
const built: string[] = model.versions.map(
  (artifact: { release: { version: string } }) => artifact.release.version,
)
if (!fixtureVersions.every((version) => built.includes(version))) {
  throw new Error(
    'The site was not built with the fixture versions. Run `SHUMOKU_DOCS_SERVER_RELEASES=fixtures pnpm run docs:check` first.',
  )
}

for await (const file of glob('**/*.html', { cwd: path.join(docs, 'dist') })) {
  const html = await readFile(path.join(docs, 'dist', file), 'utf8')
  for (const filter of html.matchAll(/data-pagefind-filter="([^"]+)"/g)) {
    if (/:[^"\n]*,/.test(filter[1] ?? '')) {
      throw new Error(`${file}: inline Pagefind filters must use separate elements`)
    }
  }
  for (const match of html.matchAll(/href="([^"]+)"/g)) {
    const href = match[1]
    if (!href) continue
    const url = new URL(href, `https://docs.shumoku.dev/${file}`)
    if (url.origin !== 'https://docs.shumoku.dev') continue
    const pathname = decodeURIComponent(url.pathname)
    // An unprefixed path is redirected to the reader's language (functions/[[path]].ts).
    const targets = [path.join(docs, 'dist', pathname)]
    if (!/^\/(en|ja)(\/|$)/.test(pathname)) targets.push(path.join(docs, 'dist/en', pathname))
    const exists = await Promise.all(
      targets
        .flatMap((target) => [target, path.join(target, 'index.html'), `${target}.html`])
        .map((candidate) =>
          access(candidate).then(
            () => true,
            () => false,
          ),
        ),
    )
    if (!exists.some(Boolean)) throw new Error(`${file}: broken link ${href}`)
  }
}
const apiPage = await readFile(path.join(docs, 'dist/ja/server/0.0.1/api.html'), 'utf8')
if (!apiPage.includes('href="/ja/server/0.0.2/api"'))
  throw new Error('Version switch lost API page')
console.log('[docs] Multiple-version build, switch links, and internal links passed')
