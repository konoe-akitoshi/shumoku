import { defineParams } from '@sveltejs/kit/params'

export const params = defineParams({
  lang: (param) => (param === 'en' || param === 'ja' ? param : undefined),
  // Keep `.md` mirrors and `llms.txt` indexes off the HTML routes so their own endpoints match.
  html: (param) =>
    param.endsWith('.md') || param === 'llms.txt' || param.endsWith('/llms.txt')
      ? undefined
      : param,
})
