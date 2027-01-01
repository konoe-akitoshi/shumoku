import { describe, expect, it } from 'vitest'
import { Lang } from '#lib/domain/site.ts'
import { onRequest } from '../../../../../../functions/[[path]]'
import {
  languagePreferenceCookie,
  languageRedirect,
  preferredLanguage,
  unprefixedPage,
} from './i18n'

describe('entry language negotiation', () => {
  it.each([
    ['ja-JP,ja;q=0.9,en;q=0.8', 'ja'],
    ['en-US,en;q=0.9,ja;q=0.5', 'en'],
    ['fr-FR,ja;q=0.9,en;q=0.8', 'ja'],
    ['en;q=0.2,ja;q=0.9', 'ja'],
    ['ja;q=0,en;q=0.8', 'en'],
    ['en;q=0,*;q=0.8', 'ja'],
    ['ja;q=oops,en', 'en'],
    ['fr', 'en'],
    ['', 'en'],
  ])('%s → %s', (header, expected) => expect(preferredLanguage(header, null)).toBe(expected))
  it('gives the explicit preference priority and ignores invalid cookies', () => {
    expect(preferredLanguage('ja', 'other=x; shumoku_language=en')).toBe('en')
    expect(preferredLanguage('ja', 'shumoku_language=fr')).toBe('ja')
  })
  it('shares production preference without setting a domain on preview or localhost', () => {
    expect(
      languagePreferenceCookie(Lang.seal('ja'), new URL('https://docs.shumoku.dev')),
    ).toContain('; Secure; Domain=shumoku.dev')
    expect(
      languagePreferenceCookie(Lang.seal('en'), new URL('https://preview.vercel.app')),
    ).not.toContain('Domain=')
    expect(
      languagePreferenceCookie(Lang.seal('en'), new URL('http://localhost:4340')),
    ).not.toContain('Secure')
  })
  it('does not cache a personalized redirect or set an inferred preference', () => {
    const response = languageRedirect(
      new Request('https://www.shumoku.dev/?source=example', {
        headers: { 'accept-language': 'ja' },
      }),
    )
    expect(response.status).toBe(307)
    expect(response.headers.get('location')).toBe('/ja?source=example')
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(response.headers.get('vary')).toBe('Accept-Language, Cookie')
    expect(response.headers.has('set-cookie')).toBe(false)
  })
  it('uses the same response on Cloudflare', async () => {
    const response = await onRequest({
      request: new Request('https://docs.shumoku.dev/', { headers: { 'accept-language': 'ja' } }),
      env: { ASSETS: { fetch: async () => new Response('home', { status: 200 }) } },
    })
    expect(response.headers.get('location')).toBe('/ja')
    expect(response.headers.get('cache-control')).toContain('no-store')
  })
})

describe('unprefixed deep links', () => {
  // The static site: the pages that exist, and a 404 for everything else.
  const site = (pages: string[]) => ({
    fetch: async (request: Request) =>
      pages.includes(new URL(request.url).pathname)
        ? new Response('page', { status: 200 })
        : new Response('not found', { status: 404 }),
  })
  const pages = ['/en/library/yaml', '/ja/library/yaml', '/robots.txt', '/en/only']
  const get = (path: string, language?: string) =>
    new Request(`https://docs.shumoku.dev${path}`, {
      headers: language ? { 'accept-language': language } : {},
    })

  it("sends a known page to the visitor's language, keeping the query", async () => {
    const response = await unprefixedPage(get('/library/yaml?x=1', 'ja'), site(pages))
    expect(response.status).toBe(307)
    expect(response.headers.get('location')).toBe('/ja/library/yaml?x=1')
    expect(response.headers.get('vary')).toBe('Accept-Language, Cookie')
    expect(response.headers.get('cache-control')).toBe('private, no-store')
  })
  it('sends a crawler, which names no language, to English', async () => {
    const response = await unprefixedPage(get('/library/yaml'), site(pages))
    expect(response.headers.get('location')).toBe('/en/library/yaml')
  })
  it('serves a file that exists at the path itself', async () => {
    expect((await unprefixedPage(get('/robots.txt', 'ja'), site(pages))).status).toBe(200)
  })
  it('keeps an unknown path a 404 instead of redirecting to one', async () => {
    expect((await unprefixedPage(get('/no/such/page', 'ja'), site(pages))).status).toBe(404)
    expect((await unprefixedPage(get('/only', 'ja'), site(pages))).status).toBe(404)
  })
  it('never redirects a URL that names its language', async () => {
    expect((await unprefixedPage(get('/en/missing', 'ja'), site(pages))).status).toBe(404)
  })
  it('redirects when the localized target is itself a 3xx redirect rule', async () => {
    const withRedirect = {
      fetch: async (request: Request) =>
        new URL(request.url).pathname === '/en/server'
          ? new Response(null, { status: 302, headers: { location: '/en/server/0.0.2' } })
          : new Response('not found', { status: 404 }),
    }
    const response = await unprefixedPage(get('/server'), withRedirect)
    expect(response.status).toBe(307)
    expect(response.headers.get('location')).toBe('/en/server')
  })
  it('answers the same way on Cloudflare, and passes other methods through', async () => {
    const env = { ASSETS: site(pages) }
    const response = await onRequest({ request: get('/library/yaml', 'ja'), env })
    expect(response.headers.get('location')).toBe('/ja/library/yaml')
    const post = new Request('https://docs.shumoku.dev/library/yaml', { method: 'POST' })
    expect((await onRequest({ request: post, env })).status).toBe(404)
  })
})
