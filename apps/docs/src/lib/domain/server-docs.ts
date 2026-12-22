import { Result } from '@praha/byethrow'
import { pipe } from '@shumoku/utils'
import * as v from 'valibot'
import { Enum, Val } from 'valof'
import { PluginsReferenceModel, ServerReferenceModel } from '#lib/domain/reference.js'
import { RepositoryPage } from '#lib/domain/repository.js'
import { ServerVersion } from '#lib/domain/server-version.js'
import { LocaleSchema } from '#lib/domain/site.js'
import {
  optionalField,
  parseWithContext,
  schemaFrom,
  type SealInput,
  type SchemaParseError,
} from '#lib/shared/valibot.js'

const ServerDocsChannelSchema = v.picklist(['development', 'beta', 'stable'])
export type ServerDocsChannel = Val<
  'ServerDocsChannel',
  v.InferOutput<typeof ServerDocsChannelSchema>
>
export const ServerDocsChannel = Val.companion<ServerDocsChannel>()
  .implSeal(
    (
      value: SealInput<typeof ServerDocsChannelSchema>,
      seal,
    ): Result.Result<ServerDocsChannel, SchemaParseError> =>
      pipe(parseWithContext(ServerDocsChannelSchema, value, 'ServerDocsChannel'), Result.map(seal)),
  )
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
  .implSeal(
    (
      value: SealInput<typeof ServerGuideArtifactSchema>,
      seal,
    ): Result.Result<ServerGuideArtifact, SchemaParseError> =>
      pipe(
        parseWithContext(ServerGuideArtifactSchema, value, 'ServerGuideArtifact'),
        Result.map(seal),
      ),
  )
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

const NavigationLinkSchema = v.object({ label: v.string(), href: v.string() })

const NavigationGroupSchema = v.object({
  label: v.string(),
  links: v.array(NavigationLinkSchema),
})

export type ArtifactNavigationItem = Enum<
  'ArtifactNavigationItem',
  {
    Link: v.InferOutput<typeof NavigationLinkSchema>
    Group: v.InferOutput<typeof NavigationGroupSchema>
  }
>
export const ArtifactNavigationItem = Enum.companion<ArtifactNavigationItem>().build()

const ArtifactNavigationItemsSchema = v.array(
  v.union([
    v.pipe(
      NavigationLinkSchema,
      v.transform((link) => ArtifactNavigationItem.Link.create(link)),
    ),
    v.pipe(
      NavigationGroupSchema,
      v.transform((group) => ArtifactNavigationItem.Group.create(group)),
    ),
  ]),
)

const ArtifactNavigationSchema = v.object({
  en: ArtifactNavigationItemsSchema,
  ja: ArtifactNavigationItemsSchema,
})
export type ArtifactNavigation = Val<
  'ArtifactNavigation',
  v.InferOutput<typeof ArtifactNavigationSchema>
>
export const ArtifactNavigation = Val.companion<ArtifactNavigation>()
  .implSeal(
    (
      value: SealInput<typeof ArtifactNavigationSchema>,
      seal,
    ): Result.Result<ArtifactNavigation, SchemaParseError> =>
      pipe(
        parseWithContext(ArtifactNavigationSchema, value, 'ArtifactNavigation'),
        Result.map(seal),
      ),
  )
  .implAssoc(({ seal }) => ({
    fromRaw: (
      value: unknown,
      context: string,
    ): Result.Result<ArtifactNavigation, SchemaParseError> =>
      parseWithContext(schemaFrom(seal), value, context),
  }))
  .build()

const ServerDocsReleaseSchema = v.object({
  version: schemaFrom(ServerVersion.seal),
  productVersion: v.string(),
  channel: schemaFrom(ServerDocsChannel.seal),
  tag: v.nullable(v.string()),
  sourceCommit: v.string(),
})
export type ServerDocsRelease = Val<
  'ServerDocsRelease',
  v.InferOutput<typeof ServerDocsReleaseSchema>
>
export const ServerDocsRelease = Val.companion<ServerDocsRelease>()
  .implSeal(
    (
      value: SealInput<typeof ServerDocsReleaseSchema>,
      seal,
    ): Result.Result<ServerDocsRelease, SchemaParseError> =>
      pipe(parseWithContext(ServerDocsReleaseSchema, value, 'ServerDocsRelease'), Result.map(seal)),
  )
  .implAssoc(({ seal }) => ({
    // oxlint-disable-next-line valof/no-unused-member -- the generation scripts call it
    fromRaw: (
      value: unknown,
      context: string,
    ): Result.Result<ServerDocsRelease, SchemaParseError> =>
      parseWithContext(schemaFrom(seal), value, context),
  }))
  .build()

export type ArtifactIntegrityInputs = Val.Record<'ArtifactIntegrityInputs', string, string>
export const ArtifactIntegrityInputs = Val.Record.companion<ArtifactIntegrityInputs>().build()

const ArtifactIntegritySchema = v.object({
  algorithm: v.literal('sha256'),
  inputs: v.pipe(
    // A sealed record reads a missing key as `undefined`, which `v.record` does not take.
    v.custom<Readonly<Record<string, string | undefined>>>(() => true),
    v.record(v.string(), v.string()),
    v.transform((inputs) => ArtifactIntegrityInputs.fromEntries(Object.entries(inputs))),
  ),
  contentDigest: v.string(),
})
export type ArtifactIntegrity = Val<
  'ArtifactIntegrity',
  v.InferOutput<typeof ArtifactIntegritySchema>
>
export const ArtifactIntegrity = Val.companion<ArtifactIntegrity>()
  .implSeal(
    (
      value: SealInput<typeof ArtifactIntegritySchema>,
      seal,
    ): Result.Result<ArtifactIntegrity, SchemaParseError> =>
      pipe(parseWithContext(ArtifactIntegritySchema, value, 'ArtifactIntegrity'), Result.map(seal)),
  )
  .build()

const ServerDocsArtifactSchema = v.object({
  schemaVersion: v.literal(2),
  product: v.literal('server'),
  release: schemaFrom(ServerDocsRelease.seal),
  references: v.object({
    api: schemaFrom(ServerReferenceModel.seal),
    plugins: schemaFrom(PluginsReferenceModel.seal),
  }),
  guides: v.array(schemaFrom(ServerGuideArtifact.seal)),
  pages: v.array(schemaFrom(RepositoryPage.seal)),
  navigation: optionalField(schemaFrom(ArtifactNavigation.seal)),
  integrity: schemaFrom(ArtifactIntegrity.seal),
})
export type ServerDocsArtifact = Val<
  'ServerDocsArtifact',
  v.InferOutput<typeof ServerDocsArtifactSchema>
>
export const ServerDocsArtifact = Val.companion<ServerDocsArtifact>()
  .implSeal(
    (
      value: SealInput<typeof ServerDocsArtifactSchema>,
      seal,
    ): Result.Result<ServerDocsArtifact, SchemaParseError> =>
      pipe(
        parseWithContext(ServerDocsArtifactSchema, value, 'ServerDocsArtifact'),
        Result.map(seal),
      ),
  )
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

const ServerVersionsModelSchema = v.object({
  schemaVersion: v.literal(1),
  aliases: v.object({
    latest: optionalField(schemaFrom(ServerVersion.seal)),
    beta: optionalField(schemaFrom(ServerVersion.seal)),
    next: optionalField(schemaFrom(ServerVersion.seal)),
  }),
  versions: v.array(schemaFrom(ServerDocsArtifact.seal)),
})
export type ServerVersionsModel = Val<
  'ServerVersionsModel',
  v.InferOutput<typeof ServerVersionsModelSchema>
>
export const ServerVersionsModel = Val.companion<ServerVersionsModel>()
  .implSeal(
    (
      value: SealInput<typeof ServerVersionsModelSchema>,
      seal,
    ): Result.Result<ServerVersionsModel, SchemaParseError> =>
      pipe(
        parseWithContext(ServerVersionsModelSchema, value, 'ServerVersionsModel'),
        Result.map(seal),
      ),
  )
  .impl(() => ({
    find: (model, version: ServerVersion) =>
      model.versions.find((artifact) => artifact.release.version === version),
    /** The version the site opens first: the latest stable, else the beta, else next. */
    selected: ({ aliases, versions }) => {
      const version = aliases.latest ?? aliases.beta ?? aliases.next

      return versions.find((artifact) => artifact.release.version === version)
    },
  }))
  .implAssoc(({ seal }) => ({
    fromRaw: (
      value: unknown,
      context: string,
    ): Result.Result<ServerVersionsModel, SchemaParseError> =>
      parseWithContext(schemaFrom(seal), value, context),
  }))
  .build()
