import { createPageSources, DocsCatalog } from '#lib/server/pages.js'

/** Every page of the site. It imports each route's `source.ts`, so a `source.ts` cannot use it. */
export const docsCatalog = new DocsCatalog(createPageSources())
