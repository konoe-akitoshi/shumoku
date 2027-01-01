import { type } from 'arktype'
import { Enum, schema, Val } from 'valof'
import {
  PluginsReferenceModel,
  PluginsReferenceModelSchema,
  ServerReferenceModel,
  ServerReferenceModelSchema,
} from '#lib/domain/reference.ts'
import { RepositoryPage, RepositoryPageSchema } from '#lib/domain/repository.ts'
import { ServerVersion, ServerVersionSchema } from '#lib/domain/server-version.ts'
import { type Lang, LocaleSchema } from '#lib/domain/site.ts'
import { optionalField, parse, unwrap, valSchema } from '#lib/shared/schema.ts'

const ServerDocsChannelSchema = type("'development' | 'beta' | 'stable'")
export type ServerDocsChannel = Val<'ServerDocsChannel', typeof ServerDocsChannelSchema.infer>
export const ServerDocsChannel = Val.companion<ServerDocsChannel>()
  .use(schema(ServerDocsChannelSchema, unwrap))
  .build()

const ServerGuideArtifactSchema = type({
  id: 'string',
  title: 'string',
  description: 'string',
  locale: LocaleSchema,
  canonicalLocale: LocaleSchema,
  slug: 'string',
  status: 'string',
  audience: 'string',
  owner: 'string',
  related: 'string[]',
  file: 'string',
  body: 'string',
})
export type ServerGuideArtifact = Val<'ServerGuideArtifact', typeof ServerGuideArtifactSchema.infer>
export const ServerGuideArtifact = Val.companion<ServerGuideArtifact>()
  .use(schema(ServerGuideArtifactSchema, unwrap))
  .impl(() => ({
    routeSlug: (guide): string => guide.slug.replace(/^server\/?/, ''),
    /** The Markdown body with its links pointing at the docs of `version`. */
    versionedBody: ({ body, locale }, version: ServerVersion): string => {
      const base = `/${locale}/server/${version}`

      return body
        .replaceAll(`/${locale}/guides/server`, `${base}/guides`)
        .replaceAll(`/${locale}/reference/server`, `${base}/api`)
        .replaceAll(`/${locale}/reference/plugins`, `${base}/plugins`)
        .replaceAll(`/${locale}/reference/yaml`, `/${locale}/library/yaml`)
    },
  }))
  .build()

const NavigationLinkSchema = type({ label: 'string', href: 'string' })

const NavigationGroupSchema = type({
  label: 'string',
  links: NavigationLinkSchema.array(),
})

export type ArtifactNavigationItem = Enum<
  'ArtifactNavigationItem',
  {
    Link: typeof NavigationLinkSchema.infer
    Group: typeof NavigationGroupSchema.infer
  }
>
export const ArtifactNavigationItem = Enum.companion<ArtifactNavigationItem>().build()

const ArtifactNavigationItemsSchema = NavigationLinkSchema.or(NavigationGroupSchema)
  .pipe((item) =>
    'href' in item
      ? ArtifactNavigationItem.Link.create({ label: item.label, href: item.href })
      : ArtifactNavigationItem.Group.create({ label: item.label, links: item.links }),
  )
  .array()

const ArtifactNavigationSchema = type({
  en: ArtifactNavigationItemsSchema,
  ja: ArtifactNavigationItemsSchema,
})
export type ArtifactNavigation = Val<'ArtifactNavigation', typeof ArtifactNavigationSchema.infer>
export const ArtifactNavigation = Val.companion<ArtifactNavigation>()
  .use(schema(ArtifactNavigationSchema, unwrap))
  .build()

export const ServerDocsReleaseSchema = type({
  version: valSchema(ServerVersionSchema, ServerVersion),
  productVersion: 'string',
  channel: valSchema(ServerDocsChannelSchema, ServerDocsChannel),
  tag: 'string | null',
  sourceCommit: 'string',
})
export type ServerDocsRelease = Val<'ServerDocsRelease', typeof ServerDocsReleaseSchema.infer>
export const ServerDocsRelease = Val.companion<ServerDocsRelease>()
  .use(schema(ServerDocsReleaseSchema, unwrap))
  .build()

export type ArtifactIntegrityInputs = Val.Record<'ArtifactIntegrityInputs', Record<string, string>>
export const ArtifactIntegrityInputs = Val.Record.companion<ArtifactIntegrityInputs>().build()

export const ArtifactIntegritySchema = type({
  algorithm: "'sha256'",
  inputs: type({ '[string]': 'string' }).pipe((inputs) =>
    ArtifactIntegrityInputs.fromEntries(Object.entries(inputs)),
  ),
  contentDigest: 'string',
})
export type ArtifactIntegrity = Val<'ArtifactIntegrity', typeof ArtifactIntegritySchema.infer>
export const ArtifactIntegrity = Val.companion<ArtifactIntegrity>()
  .use(schema(ArtifactIntegritySchema, unwrap))
  .build()

const ServerDocsArtifactSchema = type({
  schemaVersion: '2',
  product: "'server'",
  release: valSchema(ServerDocsReleaseSchema, ServerDocsRelease),
  references: {
    api: valSchema(ServerReferenceModelSchema, ServerReferenceModel),
    plugins: valSchema(PluginsReferenceModelSchema, PluginsReferenceModel),
  },
  guides: valSchema(ServerGuideArtifactSchema, ServerGuideArtifact).array(),
  pages: valSchema(RepositoryPageSchema, RepositoryPage).array(),
  navigation: optionalField(valSchema(ArtifactNavigationSchema, ArtifactNavigation)),
  integrity: valSchema(ArtifactIntegritySchema, ArtifactIntegrity),
})
export type ServerDocsArtifact = Val<'ServerDocsArtifact', typeof ServerDocsArtifactSchema.infer>
export const ServerDocsArtifact = Val.companion<ServerDocsArtifact>()
  .use(schema(ServerDocsArtifactSchema, unwrap))
  .impl(() => ({
    /** The guides in `lang`, sorted by title. */
    localizedGuides: (artifact, lang: Lang): ServerGuideArtifact[] =>
      artifact.guides
        .filter((guide) => guide.locale === lang)
        .sort((left, right) => left.title.localeCompare(right.title)),
    /** Where `pathname`, a page of `current`, is in `target`, or `target`'s first page. */
    correspondingPath: (
      current,
      target: ServerDocsArtifact,
      lang: Lang,
      pathname: string,
    ): string => {
      const suffix = pathname
        .replace(/\/$/, '')
        .slice(`/${lang}/server/${current.release.version}`.length)
      const base = `/${lang}/server/${target.release.version}`
      if (!suffix) return base
      if (suffix === '/api' || suffix === '/plugins') return `${base}${suffix}`

      const guide = current.guides.find(
        (item) =>
          item.locale === lang && `/guides/${ServerGuideArtifact.routeSlug(item)}` === suffix,
      )
      if (guide) {
        const match = target.guides.find((item) => item.id === guide.id && item.locale === lang)
        return match ? `${base}/guides/${ServerGuideArtifact.routeSlug(match)}` : base
      }

      const page = current.pages.find((item) => `/${item.route}` === suffix)
      if (page) {
        const match = target.pages.find(
          (item) => item.id === page.id && !RepositoryPage.isPrivate(item),
        )
        return match ? `${base}/${match.route}` : base
      }

      if (
        target.references.api.operations.some((item) => `/api/${item.id}` === suffix) ||
        target.references.plugins.plugins.some((item) => `/plugins/${item.type}` === suffix)
      ) {
        return `${base}${suffix}`
      }

      return base
    },
  }))
  .build()

const ServerVersionsModelSchema = type({
  schemaVersion: '1',
  aliases: {
    latest: optionalField(valSchema(ServerVersionSchema, ServerVersion)),
    beta: optionalField(valSchema(ServerVersionSchema, ServerVersion)),
    next: optionalField(valSchema(ServerVersionSchema, ServerVersion)),
  },
  versions: valSchema(ServerDocsArtifactSchema, ServerDocsArtifact).array(),
})
export type ServerVersionsModel = Val<'ServerVersionsModel', typeof ServerVersionsModelSchema.infer>
export const ServerVersionsModel = Val.companion<ServerVersionsModel>()
  .use(schema(ServerVersionsModelSchema, unwrap))
  .impl(() => ({
    find: (model, version: string) =>
      model.versions.find((artifact) => artifact.release.version === version),
    /** The version the site opens first: the latest stable, else the beta, else next. */
    selected: ({ aliases, versions }) => {
      const version = aliases.latest ?? aliases.beta ?? aliases.next

      return versions.find((artifact) => artifact.release.version === version)
    },
  }))
  .implAssoc(({ seal }) => ({
    parse: (value: unknown, context: string | undefined): ServerVersionsModel =>
      seal(parse(ServerVersionsModelSchema, value, context)),
  }))
  .build()
