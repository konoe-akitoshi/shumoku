import type { DocsLayoutData } from '#lib/server/layout.js'

declare global {
  namespace App {
    interface PageData {
      /** What `[lang=lang]/+layout.svelte` shows around the page. */
      layout?: DocsLayoutData
    }
  }
}

export {}
