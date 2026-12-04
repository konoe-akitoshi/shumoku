// Cloudflare Pages project root is the repository root. Every path the static files do not name
// outright comes here (see apps/docs/public/_routes.json): the home page and an unprefixed deep
// link go to the visitor's language, anything else gets the static response.
import { languageRedirect, unprefixedPage } from '../tooling/site-i18n/index'

type Context = { request: Request; env: { ASSETS: { fetch(request: Request): Promise<Response> } } }

export const onRequest = ({ request, env }: Context) => {
  if (request.method !== 'GET' && request.method !== 'HEAD') return env.ASSETS.fetch(request)
  return new URL(request.url).pathname === '/'
    ? languageRedirect(request)
    : unprefixedPage(request, env.ASSETS)
}
