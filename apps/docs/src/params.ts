import { defineParams } from '@sveltejs/kit/params'
// SvelteKit loads `src/params.ts` with Node's native ESM before Vite runs, so `.ts` is required.
import { Lang } from './lib/domain/site.ts'

export const params = defineParams({
  lang: (param) => Lang.parse(param),
  // Keep `.md` mirrors and `llms.txt` indexes off the HTML routes so their own endpoints match.
  html: (param) =>
    param.endsWith('.md') || param === 'llms.txt' || param.endsWith('/llms.txt')
      ? undefined
      : param,
})
