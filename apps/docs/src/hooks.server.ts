import type { Handle } from '@sveltejs/kit/hooks'

export const handle: Handle = ({ event, resolve }) =>
  resolve(event, {
    // Preloading every module of the page in the head competes with the first paint on a slow
    // connection; the client router still loads them before it hydrates.
    preload: ({ type }) => type !== 'js',
    // A page outside `[lang]` is English, except the cache recovery page, which leads in Japanese.
    transformPageChunk: ({ html }) =>
      html.replace('%lang%', event.params['lang'] ?? (event.route.id === '/recover' ? 'ja' : 'en')),
  })
