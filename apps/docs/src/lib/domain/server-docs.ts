import type { Result } from '@praha/byethrow'
import * as v from 'valibot'
import { Enum, Val } from 'valof'
import { PluginsReferenceModel, ServerReferenceModel } from '#lib/domain/reference.js'
import { RepositoryPage } from '#lib/domain/repository.js'
import { LocaleSchema } from '#lib/domain/site.js'
import { type SchemaParseError, optionalField, parseWithContext } from '#lib/shared/valibot.js'

const ServerDocsChannelSchema = v.picklist(['development', 'beta', 'stable'])
export type ServerDocsChannel = Val<
  'ServerDocsChannel',
  v.InferOutput<typeof ServerDocsChannelSchema>
>
export const ServerDocsChannel = Val.companion<ServerDocsChannel>()
  .implAssoc(({ seal }) => ({
    schema: () =>
      v.pipe(
        ServerDocsChannelSchema,
        v.transform((value) => seal(value)),
      ),
  }))
  .build()

const ServerGuideArtifactSchema = v.object({
  id: v.string(),
  title: v.string(),
  description: v.string(),
  locale: LocaleSchema,
  canonicalLocale: LocaleSchema,
  slug: v.string(),
  status: v.string(),
  audience: v.string(),
  owner: v.string(),
  related: v.array(v.string()),
  file: v.string(),
  body: v.string(),
})
export type ServerGuideArtifact = Val<
  'ServerGuideArtifact',
  v.InferOutput<typeof ServerGuideArtifactSchema>
>
export const ServerGuideArtifact = Val.companion<ServerGuideArtifact>()
  .impl(() => ({
    routeSlug: (guide): string => guide.slug.replace(/^server\/?/, ''),
    /** The Markdown body with its links pointing at the docs of `version`. */
    versionedBody: ({ body, locale }, version: string): string => {
      const base = `/${locale}/server/${version}`

      return body
        .replaceAll(`/${locale}/guides/server`, `${base}/guides`)
        .replaceAll(`/${locale}/reference/server`, `${base}/api`)
        .replaceAll(`/${locale}/reference/plugins`, `${base}/plugins`)
        .replaceAll(`/${locale}/reference/yaml`, `/${locale}/library/yaml`)
    },
  }))
  .implAssoc(({ seal }) => ({
    schema: () =>
      v.pipe(
        ServerGuideArtifactSchema,
        v.transform((value) => seal.nocopy(value)),
      ),
  }))
  .build()

const ArtifactNavigationLinkSchema = v.object({ label: v.string(), href: v.string() })
export type ArtifactNavigationLink = Val<
  'ArtifactNavigationLink',
  v.InferOutput<typeof ArtifactNavigationLinkSchema>
>
export const ArtifactNavigationLink = Val.companion<ArtifactNavigationLink>()
  .implAssoc(({ seal }) => ({
    schema: () =>
      v.pipe(
        ArtifactNavigationLinkSchema,
        v.transform((value) => seal.nocopy(value)),
      ),
  }))
  .build()

const ArtifactNavigationItemSchema = {
  Shared: v.object({ label: v.string() }),
  Link: v.object({ href: v.string() }),
  Group: v.object({ links: v.array(ArtifactNavigationLink.schema()) }),
}
export type ArtifactNavigationItem = Enum<
  'ArtifactNavigationItem',
  {
    Link: v.InferOutput<typeof ArtifactNavigationItemSchema.Link>
    Group: v.InferOutput<typeof ArtifactNavigationItemSchema.Group>
  },
  v.InferOutput<typeof ArtifactNavigationItemSchema.Shared>
>
export const ArtifactNavigationItem = Enum.companion<ArtifactNavigationItem>()
  .implAssoc(() => ({
    schema: (): v.GenericSchema<unknown, ArtifactNavigationItem> => {
      const { Shared, Link, Group } = ArtifactNavigationItemSchema

      return v.union([
        v.pipe(
          v.object({ ...Shared.entries, ...Link.entries }),
          v.transform((value) => ArtifactNavigationItem.Link.create.nocopy(value)),
        ),
        v.pipe(
          v.object({ ...Shared.entries, ...Group.entries }),
          v.transform((value) => ArtifactNavigationItem.Group.create.nocopy(value)),
        ),
      ])
    },
  }))
  .build()

const ArtifactNavigationSchema = v.object({
  en: v.array(ArtifactNavigationItem.schema()),
  ja: v.array(ArtifactNavigationItem.schema()),
})
export type ArtifactNavigation = Val<
  'ArtifactNavigation',
  v.InferOutput<typeof ArtifactNavigationSchema>
>
export const ArtifactNavigation = Val.companion<ArtifactNavigation>()
  .implAssoc(({ seal }) => ({
    schema: () =>
      v.pipe(
        ArtifactNavigationSchema,
        v.transform((value) => seal.nocopy(value)),
      ),
    fromRaw: (
      value: unknown,
      context: string,
    ): Result.Result<ArtifactNavigation, SchemaParseError> =>
      parseWithContext(ArtifactNavigation.schema(), value, context),
  }))
  .build()

const ServerDocsReleaseSchema = v.object({
  version: v.string(),
  productVersion: v.string(),
  channel: ServerDocsChannel.schema(),
  tag: v.nullable(v.string()),
  sourceCommit: v.string(),
})
export type ServerDocsRelease = Val<
  'ServerDocsRelease',
  v.InferOutput<typeof ServerDocsReleaseSchema>
>
export const ServerDocsRelease = Val.companion<ServerDocsRelease>()
  .implAssoc(({ seal }) => ({
    schema: () =>
      v.pipe(
        ServerDocsReleaseSchema,
        v.transform((value) => seal.nocopy(value)),
      ),
    fromRaw: (
      value: unknown,
      context: string,
    ): Result.Result<ServerDocsRelease, SchemaParseError> =>
      parseWithContext(ServerDocsRelease.schema(), value, context),
  }))
  .build()

const ServerDocsReferencesSchema = v.object({
  api: ServerReferenceModel.schema(),
  plugins: PluginsReferenceModel.schema(),
})
export type ServerDocsReferences = Val<
  'ServerDocsReferences',
  v.InferOutput<typeof ServerDocsReferencesSchema>
>
export const ServerDocsReferences = Val.companion<ServerDocsReferences>()
  .implAssoc(({ seal }) => ({
    schema: () =>
      v.pipe(
        ServerDocsReferencesSchema,
        v.transform((value) => seal.nocopy(value)),
      ),
  }))
  .build()

const ArtifactIntegrityInputsSchema = v.record(v.string(), v.string())
export type ArtifactIntegrityInputs = Val.Record<
  'ArtifactIntegrityInputs',
  v.InferOutput<typeof ArtifactIntegrityInputsSchema.key>,
  v.InferOutput<typeof ArtifactIntegrityInputsSchema.value>
>
export const ArtifactIntegrityInputs = Val.Record.companion<ArtifactIntegrityInputs>()
  .implAssoc(({ fromEntries }) => ({
    schema: () =>
      v.pipe(
        ArtifactIntegrityInputsSchema,
        v.transform((inputs) => fromEntries(Object.entries(inputs))),
      ),
  }))
  .build()

const ArtifactIntegritySchema = v.object({
  algorithm: v.literal('sha256'),
  inputs: ArtifactIntegrityInputs.schema(),
  contentDigest: v.string(),
})
export type ArtifactIntegrity = Val<
  'ArtifactIntegrity',
  v.InferOutput<typeof ArtifactIntegritySchema>
>
export const ArtifactIntegrity = Val.companion<ArtifactIntegrity>()
  .implAssoc(({ seal }) => ({
    schema: () =>
      v.pipe(
        ArtifactIntegritySchema,
        v.transform((value) => seal.nocopy(value)),
      ),
  }))
  .build()

const ServerDocsArtifactSchema = v.object({
  schemaVersion: v.literal(2),
  product: v.literal('server'),
  release: ServerDocsRelease.schema(),
  references: ServerDocsReferences.schema(),
  guides: v.array(ServerGuideArtifact.schema()),
  pages: v.array(RepositoryPage.schema()),
  navigation: optionalField(ArtifactNavigation.schema()),
  integrity: ArtifactIntegrity.schema(),
})
export type ServerDocsArtifact = Val<
  'ServerDocsArtifact',
  v.InferOutput<typeof ServerDocsArtifactSchema>
>
export const ServerDocsArtifact = Val.companion<ServerDocsArtifact>()
  .impl(() => ({
    /** The guides in `lang`, sorted by title. */
    localizedGuides: (artifact, lang: 'en' | 'ja'): ServerGuideArtifact[] =>
      artifact.guides
        .filter((guide) => guide.locale === lang)
        .sort((left, right) => left.title.localeCompare(right.title)),
    /** Where `pathname`, a page of `current`, is in `target`, or `target`'s first page. */
    correspondingPath: (
      current,
      target: ServerDocsArtifact,
      lang: 'en' | 'ja',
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
          (item) => item.id === page.id && item.publication !== 'private',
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
  .implAssoc(({ seal }) => ({
    schema: () =>
      v.pipe(
        ServerDocsArtifactSchema,
        v.transform((value) => seal.nocopy(value)),
      ),
  }))
  .build()

const ServerVersionAliasesSchema = v.object({
  latest: optionalField(v.string()),
  beta: optionalField(v.string()),
  next: optionalField(v.string()),
})
export type ServerVersionAliases = Val<
  'ServerVersionAliases',
  v.InferOutput<typeof ServerVersionAliasesSchema>
>
export const ServerVersionAliases = Val.companion<ServerVersionAliases>()
  .implAssoc(({ seal }) => ({
    schema: () =>
      v.pipe(
        ServerVersionAliasesSchema,
        v.transform((value) => seal.nocopy(value)),
      ),
  }))
  .build()

const ServerVersionsModelSchema = v.object({
  schemaVersion: v.literal(1),
  aliases: ServerVersionAliases.schema(),
  versions: v.array(ServerDocsArtifact.schema()),
})
export type ServerVersionsModel = Val<
  'ServerVersionsModel',
  v.InferOutput<typeof ServerVersionsModelSchema>
>
export const ServerVersionsModel = Val.companion<ServerVersionsModel>()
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
    schema: () =>
      v.pipe(
        ServerVersionsModelSchema,
        v.transform((value) => seal.nocopy(value)),
      ),
    fromRaw: (
      value: unknown,
      context: string,
    ): Result.Result<ServerVersionsModel, SchemaParseError> =>
      parseWithContext(ServerVersionsModel.schema(), value, context),
  }))
  .build()
