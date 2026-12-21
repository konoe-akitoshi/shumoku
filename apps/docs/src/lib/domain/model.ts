// Shared generated-content domain models and schemas; browser-safe (no node:* imports).
import { Result } from '@praha/byethrow'
import { ErrorFactory } from '@praha/error-factory'
import * as v from 'valibot'
import { Enum, Val } from 'valof'

export class ModelParseError extends ErrorFactory({
  name: 'ModelParseError',
  message: ({ context, details }) => `${context}: ${details}`,
  fields: ErrorFactory.fields<{ context: string; details: string }>(),
}) {}

export class MissingRepositorySourceError extends ErrorFactory({
  name: 'MissingRepositorySourceError',
  message: ({ pageId }) => `Repository page ${pageId} has no source`,
  fields: ErrorFactory.fields<{ pageId: string }>(),
}) {}

function optionalField<const T extends v.GenericSchema>(schema: T) {
  return v.optional(schema, () => undefined)
}

export function parseModel<T>(
  schema: v.GenericSchema<unknown, T>,
  value: unknown,
  context: string,
): Result.Result<T, ModelParseError> {
  const result = v.safeParse(schema, value)
  if (!result.success) {
    return Result.fail(new ModelParseError({ context, details: v.summarize(result.issues) }))
  }

  return Result.succeed(result.output)
}

export const LocaleSchema = v.picklist(['en', 'ja'])

const SourceLocationSchema = v.object({ file: v.string(), url: v.string() })
export type SourceLocation = Val<'SourceLocation', v.InferOutput<typeof SourceLocationSchema>>
export const SourceLocation = Val.companion<SourceLocation>()
  .implAssoc(({ seal }) => ({
    schema: () =>
      v.pipe(
        SourceLocationSchema,
        v.transform((value) => seal.nocopy(value)),
      ),
  }))
  .build()

export type LineSourceLocation = Val<
  'LineSourceLocation',
  { file: string; line: number; url: string }
>
export const LineSourceLocation = Val.companion<LineSourceLocation>().build()

const PackageInfoSchema = v.object({ name: v.string(), version: v.string() })
export type PackageInfo = Val<'PackageInfo', v.InferOutput<typeof PackageInfoSchema>>
export const PackageInfo = Val.companion<PackageInfo>()
  .implAssoc(({ seal }) => ({
    schema: () =>
      v.pipe(
        PackageInfoSchema,
        v.transform((value) => seal.nocopy(value)),
      ),
    fromRaw: (value: unknown, context: string): Result.Result<PackageInfo, ModelParseError> =>
      parseModel(PackageInfo.schema(), value, context),
  }))
  .build()

export type ReferenceParameter = Val<
  'ReferenceParameter',
  {
    name: string
    type: string
    description: string
    optional: boolean
    defaultValue: string | undefined
  }
>
export const ReferenceParameter = Val.companion<ReferenceParameter>().build()

export type ReferenceSymbol = Val<
  'ReferenceSymbol',
  {
    id: string
    name: string
    kind: 'function'
    summary: string
    signature: string
    parameters: ReferenceParameter[]
    returns: string
    source: LineSourceLocation
  }
>
export const ReferenceSymbol = Val.companion<ReferenceSymbol>().build()

export type PackageReferenceModel = Val<
  'PackageReferenceModel',
  {
    package: PackageInfo
    symbols: ReferenceSymbol[]
  }
>
export const PackageReferenceModel = Val.companion<PackageReferenceModel>().build()

const ApiRequestBodySchema = v.object({
  required: v.boolean(),
  contentTypes: v.array(v.string()),
  schema: v.string(),
})
export type ApiRequestBody = Val<'ApiRequestBody', v.InferOutput<typeof ApiRequestBodySchema>>
export const ApiRequestBody = Val.companion<ApiRequestBody>()
  .implAssoc(({ seal }) => ({
    schema: () =>
      v.pipe(
        ApiRequestBodySchema,
        v.transform((value) => seal.nocopy(value)),
      ),
  }))
  .build()

const ApiResponseSchema = v.object({
  status: v.string(),
  description: v.string(),
  schema: optionalField(v.string()),
})
export type ApiResponse = Val<'ApiResponse', v.InferOutput<typeof ApiResponseSchema>>
export const ApiResponse = Val.companion<ApiResponse>()
  .implAssoc(({ seal }) => ({
    schema: () =>
      v.pipe(
        ApiResponseSchema,
        v.transform((value) => seal.nocopy(value)),
      ),
  }))
  .build()

const ApiOperationSchema = v.object({
  id: v.string(),
  method: v.string(),
  path: v.string(),
  summary: v.string(),
  tags: v.array(v.string()),
  authentication: v.array(v.string()),
  requestBody: optionalField(ApiRequestBody.schema()),
  responses: v.array(ApiResponse.schema()),
  source: SourceLocation.schema(),
})
export type ApiOperation = Val<'ApiOperation', v.InferOutput<typeof ApiOperationSchema>>
export const ApiOperation = Val.companion<ApiOperation>()
  .implAssoc(({ seal }) => ({
    schema: () =>
      v.pipe(
        ApiOperationSchema,
        v.transform((value) => seal.nocopy(value)),
      ),
  }))
  .build()

const ServerApiInfoSchema = v.object({
  title: v.string(),
  version: v.string(),
  description: v.string(),
})
export type ServerApiInfo = Val<'ServerApiInfo', v.InferOutput<typeof ServerApiInfoSchema>>
export const ServerApiInfo = Val.companion<ServerApiInfo>()
  .implAssoc(({ seal }) => ({
    schema: () =>
      v.pipe(
        ServerApiInfoSchema,
        v.transform((value) => seal.nocopy(value)),
      ),
  }))
  .build()

const ServerReferenceModelSchema = v.object({
  schemaVersion: v.literal(1),
  api: ServerApiInfo.schema(),
  operations: v.array(ApiOperation.schema()),
})
export type ServerReferenceModel = Val<
  'ServerReferenceModel',
  v.InferOutput<typeof ServerReferenceModelSchema>
>
export const ServerReferenceModel = Val.companion<ServerReferenceModel>()
  .implAssoc(({ seal }) => ({
    schema: () =>
      v.pipe(
        ServerReferenceModelSchema,
        v.transform((value) => seal.nocopy(value)),
      ),
    fromRaw: (
      value: unknown,
      context: string,
    ): Result.Result<ServerReferenceModel, ModelParseError> =>
      parseModel(ServerReferenceModel.schema(), value, context),
  }))
  .build()

export type CliOption = Val<
  'CliOption',
  {
    name: string
    short: string | undefined
    type: 'string' | 'boolean'
    valueName: string | undefined
    description: string
    defaultValue: string | boolean | undefined
    choices: string[] | undefined
    group: 'output' | 'other'
  }
>
export const CliOption = Val.companion<CliOption>()
  .impl(() => ({
    label: ({ name, short, valueName }): string => {
      const long = `--${name}${valueName ? ` <${valueName}>` : ''}`

      return short ? `-${short}, ${long}` : long
    },
  }))
  .build()

export type CliCommandInput = Val<'CliCommandInput', { name: string; description: string[] }>
export const CliCommandInput = Val.companion<CliCommandInput>().build()

export type CliCommand = Val<
  'CliCommand',
  {
    name: string
    summary: string
    usage: string
    input: CliCommandInput
    options: CliOption[]
    examples: string[]
  }
>
export const CliCommand = Val.companion<CliCommand>().build()

export type CliReferenceModel = Val<
  'CliReferenceModel',
  {
    package: PackageInfo
    commands: CliCommand[]
    source: SourceLocation
  }
>
export const CliReferenceModel = Val.companion<CliReferenceModel>().build()

export type YamlReferenceField = Val<
  'YamlReferenceField',
  {
    name: string
    type: string
    description: string
    required: boolean
    values: string[] | undefined
  }
>
export const YamlReferenceField = Val.companion<YamlReferenceField>().build()

export type YamlReferenceSection = Val<
  'YamlReferenceSection',
  {
    id: string
    title: string
    description: string
    fields: YamlReferenceField[]
  }
>
export const YamlReferenceSection = Val.companion<YamlReferenceSection>().build()

export type YamlReferenceExample = Val<'YamlReferenceExample', { file: string; contents: string }>
export const YamlReferenceExample = Val.companion<YamlReferenceExample>().build()

export type YamlReferenceModel = Val<
  'YamlReferenceModel',
  {
    title: string
    /** What the YAML says, from the input model's own description. */
    description: string
    sections: YamlReferenceSection[]
    example: YamlReferenceExample
    source: SourceLocation
  }
>
export const YamlReferenceModel = Val.companion<YamlReferenceModel>().build()

const PluginFieldSchema = v.object({
  name: v.string(),
  type: v.string(),
  title: v.string(),
  required: v.boolean(),
  secret: v.boolean(),
  defaultValue: optionalField(v.string()),
  help: optionalField(v.string()),
  warning: optionalField(v.string()),
  choices: optionalField(v.array(v.string())),
})
export type PluginField = Val<'PluginField', v.InferOutput<typeof PluginFieldSchema>>
export const PluginField = Val.companion<PluginField>()
  .implAssoc(({ seal }) => ({
    schema: () =>
      v.pipe(
        PluginFieldSchema,
        v.transform((value) => seal.nocopy(value)),
      ),
  }))
  .build()

const PluginReferenceSchema = v.object({
  type: v.string(),
  displayName: v.string(),
  description: v.string(),
  version: optionalField(v.string()),
  capabilities: v.array(v.string()),
  webhook: v.boolean(),
  config: v.array(PluginField.schema()),
  options: v.array(PluginField.schema()),
  source: SourceLocation.schema(),
})
export type PluginReference = Val<'PluginReference', v.InferOutput<typeof PluginReferenceSchema>>
export const PluginReference = Val.companion<PluginReference>()
  .implAssoc(({ seal }) => ({
    schema: () =>
      v.pipe(
        PluginReferenceSchema,
        v.transform((value) => seal.nocopy(value)),
      ),
  }))
  .build()

const PluginsReferenceModelSchema = v.object({
  schemaVersion: v.literal(1),
  plugins: v.array(PluginReference.schema()),
})
export type PluginsReferenceModel = Val<
  'PluginsReferenceModel',
  v.InferOutput<typeof PluginsReferenceModelSchema>
>
export const PluginsReferenceModel = Val.companion<PluginsReferenceModel>()
  .implAssoc(({ seal }) => ({
    schema: () =>
      v.pipe(
        PluginsReferenceModelSchema,
        v.transform((value) => seal.nocopy(value)),
      ),
    fromRaw: (
      value: unknown,
      context: string,
    ): Result.Result<PluginsReferenceModel, ModelParseError> =>
      parseModel(PluginsReferenceModel.schema(), value, context),
  }))
  .build()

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

const RepositoryDocumentOwnerSchema = v.picklist(['project', 'library', 'cli', 'server', 'editor'])
export type RepositoryDocumentOwner = Val<
  'RepositoryDocumentOwner',
  v.InferOutput<typeof RepositoryDocumentOwnerSchema>
>
export const RepositoryDocumentOwner = Val.companion<RepositoryDocumentOwner>()
  .implAssoc(({ seal }) => ({
    schema: () =>
      v.pipe(
        RepositoryDocumentOwnerSchema,
        v.transform((value) => seal(value)),
      ),
  }))
  .build()

const RepositoryDocumentKindSchema = v.picklist(['overview', 'guide', 'reference', 'policy'])
export type RepositoryDocumentKind = Val<
  'RepositoryDocumentKind',
  v.InferOutput<typeof RepositoryDocumentKindSchema>
>
export const RepositoryDocumentKind = Val.companion<RepositoryDocumentKind>()
  .implAssoc(({ seal }) => ({
    schema: () =>
      v.pipe(
        RepositoryDocumentKindSchema,
        v.transform((value) => seal(value)),
      ),
  }))
  .build()

const RepositoryDocumentAudienceSchema = v.picklist(['user', 'developer', 'maintainer'])
export type RepositoryDocumentAudience = Val<
  'RepositoryDocumentAudience',
  v.InferOutput<typeof RepositoryDocumentAudienceSchema>
>
export const RepositoryDocumentAudience = Val.companion<RepositoryDocumentAudience>()
  .implAssoc(({ seal }) => ({
    schema: () =>
      v.pipe(
        RepositoryDocumentAudienceSchema,
        v.transform((value) => seal(value)),
      ),
  }))
  .build()

const RepositoryDocumentPublicationSchema = v.picklist(['public', 'unlisted', 'private'])
export type RepositoryDocumentPublication = Val<
  'RepositoryDocumentPublication',
  v.InferOutput<typeof RepositoryDocumentPublicationSchema>
>
export const RepositoryDocumentPublication = Val.companion<RepositoryDocumentPublication>()
  .implAssoc(({ seal }) => ({
    schema: () =>
      v.pipe(
        RepositoryDocumentPublicationSchema,
        v.transform((value) => seal(value)),
      ),
  }))
  .build()

const RepositoryDocumentSourceSchema = v.object({
  locale: LocaleSchema,
  file: v.string(),
  body: v.string(),
})
export type RepositoryDocumentSource = Val<
  'RepositoryDocumentSource',
  v.InferOutput<typeof RepositoryDocumentSourceSchema>
>
export const RepositoryDocumentSource = Val.companion<RepositoryDocumentSource>()
  .implAssoc(({ seal }) => ({
    schema: () =>
      v.pipe(
        RepositoryDocumentSourceSchema,
        v.transform((value) => seal.nocopy(value)),
      ),
  }))
  .build()

const LocalizedTextSchema = v.object({
  en: optionalField(v.string()),
  ja: optionalField(v.string()),
})
export type LocalizedText = Val<'LocalizedText', v.InferOutput<typeof LocalizedTextSchema>>
export const LocalizedText = Val.companion<LocalizedText>()
  .implAssoc(({ seal }) => ({
    schema: () =>
      v.pipe(
        LocalizedTextSchema,
        v.transform((value) => seal.nocopy(value)),
      ),
  }))
  .build()

const LocalizedSourcesSchema = v.object({
  en: optionalField(RepositoryDocumentSource.schema()),
  ja: optionalField(RepositoryDocumentSource.schema()),
})
export type LocalizedSources = Val<'LocalizedSources', v.InferOutput<typeof LocalizedSourcesSchema>>
export const LocalizedSources = Val.companion<LocalizedSources>()
  .impl(() => ({
    all: (sources): readonly RepositoryDocumentSource[] =>
      [sources.en, sources.ja].filter(
        (source): source is RepositoryDocumentSource => source !== undefined,
      ),
  }))
  .implAssoc(({ seal }) => ({
    schema: () =>
      v.pipe(
        LocalizedSourcesSchema,
        v.transform((value) => seal.nocopy(value)),
      ),
  }))
  .build()

const RepositoryPageSchema = v.object({
  id: v.string(),
  owner: RepositoryDocumentOwner.schema(),
  route: v.string(),
  kind: RepositoryDocumentKind.schema(),
  audience: RepositoryDocumentAudience.schema(),
  publication: RepositoryDocumentPublication.schema(),
  searchable: v.boolean(),
  canonicalLocale: LocaleSchema,
  title: LocalizedText.schema(),
  description: LocalizedText.schema(),
  sources: LocalizedSources.schema(),
})
export type RepositoryPage = Val<'RepositoryPage', v.InferOutput<typeof RepositoryPageSchema>>
export const RepositoryPage = Val.companion<RepositoryPage>()
  .impl(() => ({
    /** The page in `lang`, or in the language it has when `lang` is missing. */
    localized: (
      page,
      lang: 'en' | 'ja',
    ): Result.Result<
      {
        source: RepositoryDocumentSource
        title: string
        description: string
        fallback: boolean
      },
      MissingRepositorySourceError
    > => {
      const source =
        page.sources[lang] ??
        page.sources[page.canonicalLocale] ??
        LocalizedSources.all(page.sources)[0]
      if (!source) return Result.fail(new MissingRepositorySourceError({ pageId: page.id }))

      return Result.succeed({
        source,
        title: page.title[lang] ?? page.title[page.canonicalLocale] ?? page.id,
        description: page.description[lang] ?? page.description[page.canonicalLocale] ?? '',
        fallback: source.locale !== lang,
      })
    },
    path: ({ owner, route }, lang: 'en' | 'ja', serverVersion: string | undefined): string => {
      if (owner === 'project') return `/${lang}/${route}`

      const base =
        owner === 'server' && serverVersion
          ? `/${lang}/server/${serverVersion}`
          : `/${lang}/${owner}`

      return route === 'overview' ? base : `${base}/${route}`
    },
  }))
  .implAssoc(({ seal }) => ({
    schema: () =>
      v.pipe(
        RepositoryPageSchema,
        v.transform((value) => seal.nocopy(value)),
      ),
    fromRaw: (value: unknown, context: string): Result.Result<RepositoryPage, ModelParseError> =>
      parseModel(RepositoryPage.schema(), value, context),
  }))
  .build()

export type RepositoryDocsModel = Val<
  'RepositoryDocsModel',
  {
    sourceCommit: string
    pages: RepositoryPage[]
  }
>
export const RepositoryDocsModel = Val.companion<RepositoryDocsModel>().build()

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
    ): Result.Result<ArtifactNavigation, ModelParseError> =>
      parseModel(ArtifactNavigation.schema(), value, context),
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
    ): Result.Result<ServerVersionsModel, ModelParseError> =>
      parseModel(ServerVersionsModel.schema(), value, context),
  }))
  .build()
