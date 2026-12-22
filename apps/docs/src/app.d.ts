import type { DocsLayoutData } from '#lib/server/layout.ts'

declare global {
  namespace App {
    interface PageData {
      /** What `[lang=lang]/+layout.svelte` shows around the page. */
      layout?: DocsLayoutData
    }
  }
}

export {}
