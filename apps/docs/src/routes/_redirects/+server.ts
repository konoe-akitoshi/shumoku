import { resolve } from '$app/paths'
import { selectedServerArtifact } from '#lib/features/versioning/server-version.js'
import { langs } from '#lib/server/docs.js'
import { docsModels } from '#lib/server/instances.js'
import { unwrapResult } from '#lib/server/unwrap-result.js'
import type { RequestHandler } from './$types'

// Cloudflare Pages `_redirects`: replaces legacy meta-refresh HTML pages and Server version
// aliases with real HTTP redirects. Destinations are resolved with `$app/paths` so renamed routes
// fail typecheck.
export const prerender = true

export const GET: RequestHandler = async () => {
  const versions = unwrapResult(await docsModels.loadServerVersions())
  const selected = selectedServerArtifact(versions)?.release.version
  const beta = versions.aliases.beta

  const lines = langs.flatMap((lang) => {
    const gettingStarted = resolve('/[lang=lang]/getting-started', { lang })
    const library = resolve('/[lang=lang]/library', { lang })
    const libraryApi = resolve('/[lang=lang]/library/api', { lang })
    const libraryYaml = resolve('/[lang=lang]/library/yaml', { lang })
    const cli = resolve('/[lang=lang]/cli', { lang })
    const selectedServer = selected
      ? resolve('/[lang=lang]/server/[version=html]', { lang, version: selected })
      : resolve('/[lang=lang]', { lang })

    const serverRules = selected
      ? [
          // Version aliases (302 because the latest/beta target changes on new releases).
          `/${lang}/server ${selectedServer} 302`,
          ...(beta
            ? [
                `/${lang}/server/beta ${resolve('/[lang=lang]/server/[version=html]', { lang, version: beta })} 302`,
              ]
            : []),
          // Unversioned Server paths → selected version.
          `/${lang}/server/api ${resolve('/[lang=lang]/server/[version=html]/api', { lang, version: selected })} 302`,
          `/${lang}/server/api/* ${resolve('/[lang=lang]/server/[version=html]/api', { lang, version: selected })}/:splat 302`,
          `/${lang}/server/guides/* ${selectedServer}/guides/:splat 302`,
          `/${lang}/server/plugins ${resolve('/[lang=lang]/server/[version=html]/plugins', { lang, version: selected })} 302`,
          `/${lang}/server/plugins/* ${resolve('/[lang=lang]/server/[version=html]/plugins', { lang, version: selected })}/:splat 302`,
          // Legacy reference/server and reference/plugins paths.
          `/${lang}/reference/server ${resolve('/[lang=lang]/server/[version=html]/api', { lang, version: selected })} 301`,
          `/${lang}/reference/server/* ${resolve('/[lang=lang]/server/[version=html]/api', { lang, version: selected })}/:splat 301`,
          `/${lang}/reference/plugins ${resolve('/[lang=lang]/server/[version=html]/plugins', { lang, version: selected })} 301`,
          `/${lang}/reference/plugins/* ${resolve('/[lang=lang]/server/[version=html]/plugins', { lang, version: selected })}/:splat 301`,
          `/${lang}/guides/server/* ${selectedServer}/guides/:splat 301`,
        ]
      : []

    return [
      `/${lang}/guides/getting-started ${gettingStarted} 301`,
      `/${lang}/guides/server ${selectedServer} 301`,
      `/${lang}/library/packages ${library} 301`,
      `/${lang}/library/packages/* ${library} 301`,
      `/${lang}/reference/cli/* ${cli}/commands/:splat 301`,
      `/${lang}/reference/core ${libraryApi} 301`,
      `/${lang}/reference/core/* ${libraryApi}/:splat 301`,
      `/${lang}/reference/yaml ${libraryYaml} 301`,
      ...serverRules,
    ]
  })

  return new Response(`${lines.join('\n')}\n`, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  })
}
