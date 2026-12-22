import { siteName } from '#lib/domain/site.ts'
import type { RequestHandler } from './$types'

export const prerender = true

export const GET: RequestHandler = () =>
  new Response(
    JSON.stringify({
      id: '/',
      name: siteName,
      short_name: siteName,
      start_url: '/',
      scope: '/',
      display: 'browser',
      icons: [192, 512].map((size) => ({
        src: `/web-app-manifest-${size}x${size}.png`,
        sizes: `${size}x${size}`,
        type: 'image/png',
        purpose: 'any',
      })),
    }),
    { headers: { 'Content-Type': 'application/manifest+json' } },
  )
