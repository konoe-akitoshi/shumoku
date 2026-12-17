import { pageTitle } from '#lib/site.js'

/** What `Redirect.svelte` shows: a page that sends the reader to `destination`. */
export interface RedirectData {
  destination: string
  title: string
  label: string
}

/** The page left at a URL the site no longer uses, titled like the site's pages. */
export function movedPage(destination: string, title: string): RedirectData {
  return { destination, title: pageTitle(title), label: title }
}
