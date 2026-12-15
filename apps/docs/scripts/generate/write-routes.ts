// Writes Cloudflare Pages' `_routes.json`: which paths run the Pages Function
// (`functions/[[path]].ts` at the repository root). Only the home page and the unprefixed form of
// each top-level section do (`/library`, `/library/*`), so a link without a language reaches the
// visitor's language. Localized pages, search and assets never invoke it. The sections are read
// from the build, so a new one needs no edit here.
import { readdirSync, writeFileSync } from 'node:fs'

const dist = new URL('../../dist/', import.meta.url)
const sections = [
  ...new Set(readdirSync(new URL('en/', dist)).map((name) => name.replace(/\.(html|md)$/, ''))),
].sort()
const include = ['/', ...sections.flatMap((section) => [`/${section}`, `/${section}/*`])]
// Cloudflare's limits: at most 100 rules, each at most 100 characters.
if (include.length > 100 || include.some((rule) => rule.length > 100)) {
  throw new Error(`_routes.json: ${include.length} rules exceed Cloudflare Pages' limits`)
}
writeFileSync(
  new URL('_routes.json', dist),
  `${JSON.stringify({ version: 1, include, exclude: [] }, null, 2)}\n`,
)
console.log(
  `_routes.json: the home page and ${sections.length} unprefixed sections run the Function`,
)
