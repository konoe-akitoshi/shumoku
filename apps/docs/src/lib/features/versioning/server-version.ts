// Shared version and content resolution for generated documentation.
import { pipe } from '@shumoku/utils'
import { Val } from 'valof'
import type {
  ServerDocsArtifact,
  ServerDocsChannel,
  ServerGuideArtifact,
  ServerVersionsModel,
} from '#lib/domain/model.js'
import type { MarkdownRenderer } from '#lib/shared/markdown/markdown.js'

export type ServerVersion = Val<'ServerVersion', string>
export const ServerVersion = Val.companion<ServerVersion>().build()

export type ProductVersion = Val<'ProductVersion', string>
export const ProductVersion = Val.companion<ProductVersion>().build()

export type ServerVersionEntry = Val<
  'ServerVersionEntry',
  {
    routeVersion: ServerVersion
    productVersion: ProductVersion
    channel: ServerDocsChannel
  }
>
export const ServerVersionEntry = Val.companion<ServerVersionEntry>().build()

export type ServerVersionContext = Val<
  'ServerVersionContext',
  {
    routeVersion: ServerVersion
    productVersion: ProductVersion
    channel: ServerDocsChannel
    versions: ServerVersionEntry[]
  }
>
export const ServerVersionContext = Val.companion<ServerVersionContext>().build()

export function selectedServerArtifact(model: ServerVersionsModel): ServerDocsArtifact | undefined {
  const version = model.aliases.latest ?? model.aliases.beta ?? model.aliases.next

  return model.versions.find((artifact) => artifact.release.version === version)
}

export function versionContext(
  artifact: ServerDocsArtifact,
  model: ServerVersionsModel,
): ServerVersionContext {
  return ServerVersionContext.seal({
    routeVersion: ServerVersion.seal(artifact.release.version),
    productVersion: ProductVersion.seal(artifact.release.productVersion),
    channel: artifact.release.channel,
    versions: model.versions.map(({ release }) =>
      ServerVersionEntry.seal({
        routeVersion: ServerVersion.seal(release.version),
        productVersion: ProductVersion.seal(release.productVersion),
        channel: release.channel,
      }),
    ),
  })
}

export function localizedGuides(
  artifact: ServerDocsArtifact,
  lang: 'en' | 'ja',
): ServerGuideArtifact[] {
  return artifact.guides
    .filter((guide) => guide.locale === lang)
    .sort((left, right) => left.title.localeCompare(right.title))
}

export function guideRouteSlug(guide: ServerGuideArtifact): string {
  return guide.slug.replace(/^server\/?/, '')
}

export function correspondingServerPage(
  pathname: string,
  lang: 'en' | 'ja',
  current: ServerDocsArtifact,
  target: ServerDocsArtifact,
): string {
  const suffix = pathname
    .replace(/\/$/, '')
    .slice(`/${lang}/server/${current.release.version}`.length)
  const base = `/${lang}/server/${target.release.version}`
  if (!suffix) return base
  if (suffix === '/api' || suffix === '/plugins') return `${base}${suffix}`

  const guide = current.guides.find(
    (item) => item.locale === lang && `/guides/${guideRouteSlug(item)}` === suffix,
  )
  if (guide) {
    const match = target.guides.find((item) => item.id === guide.id && item.locale === lang)
    return match ? `${base}/guides/${guideRouteSlug(match)}` : base
  }

  const page = current.pages.find((item) => `/${item.route}` === suffix)
  if (page) {
    const match = target.pages.find((item) => item.id === page.id && item.publication !== 'private')
    return match ? `${base}/${match.route}` : base
  }

  if (
    target.references.api.operations.some((item) => `/api/${item.id}` === suffix) ||
    target.references.plugins.plugins.some((item) => `/plugins/${item.type}` === suffix)
  ) {
    return `${base}${suffix}`
  }

  return base
}

export function versionedGuideBody(body: string, lang: 'en' | 'ja', version: string): string {
  const base = `/${lang}/server/${version}`

  return body
    .replaceAll(`/${lang}/guides/server`, `${base}/guides`)
    .replaceAll(`/${lang}/reference/server`, `${base}/api`)
    .replaceAll(`/${lang}/reference/plugins`, `${base}/plugins`)
    .replaceAll(`/${lang}/reference/yaml`, `/${lang}/library/yaml`)
}

export function renderVersionedGuide(
  body: string,
  lang: 'en' | 'ja',
  version: string,
  renderer: MarkdownRenderer,
): Promise<string> {
  return pipe(versionedGuideBody(body, lang, version), (markdown) => renderer.render(markdown))
}
