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

export function sealSchema<TInput, TVal>(
  schema: v.GenericSchema<unknown, TInput>,
  seal: (value: TInput) => TVal,
) {
  return v.pipe(
    schema,
    v.transform((value) => seal(value)),
  )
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

export const localeSchema = v.picklist(['en', 'ja'])

export type SourceLocation = Val<'SourceLocation', { file: string; url: string }>
export const SourceLocation = Val.companion<SourceLocation>().build()
const sourceLocationSchema = sealSchema(
  v.object({ file: v.string(), url: v.string() }),
  SourceLocation.seal.nocopy,
)

export type LineSourceLocation = Val<
  'LineSourceLocation',
  { file: string; line: number; url: string }
>
export const LineSourceLocation = Val.companion<LineSourceLocation>().build()

export type PackageInfo = Val<'PackageInfo', { name: string; version: string }>
export const PackageInfo = Val.companion<PackageInfo>()
  .implAssoc(({ seal }) => ({
    fromRaw: (value: unknown, context: string): Result.Result<PackageInfo, ModelParseError> =>
      parseModel(
        sealSchema(v.object({ name: v.string(), version: v.string() }), seal.nocopy),
        value,
        context,
      ),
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

export type ApiRequestBody = Val<
  'ApiRequestBody',
  {
    required: boolean
    contentTypes: string[]
    schema: string
  }
>
export const ApiRequestBody = Val.companion<ApiRequestBody>().build()
const apiRequestBodySchema = sealSchema(
  v.object({
    required: v.boolean(),
    contentTypes: v.array(v.string()),
    schema: v.string(),
  }),
  ApiRequestBody.seal.nocopy,
)

export type ApiResponse = Val<
  'ApiResponse',
  {
    status: string
    description: string
    schema: string | undefined
  }
>
export const ApiResponse = Val.companion<ApiResponse>().build()
const apiResponseSchema = sealSchema(
  v.object({
    status: v.string(),
    description: v.string(),
    schema: optionalField(v.string()),
  }),
  ApiResponse.seal.nocopy,
)

export type ApiOperation = Val<
  'ApiOperation',
  {
    id: string
    method: string
    path: string
    summary: string
    tags: string[]
    authentication: string[]
    requestBody: ApiRequestBody | undefined
    responses: ApiResponse[]
    source: SourceLocation
  }
>
export const ApiOperation = Val.companion<ApiOperation>().build()
const apiOperationSchema = sealSchema(
  v.object({
    id: v.string(),
    method: v.string(),
    path: v.string(),
    summary: v.string(),
    tags: v.array(v.string()),
    authentication: v.array(v.string()),
    requestBody: optionalField(apiRequestBodySchema),
    responses: v.array(apiResponseSchema),
    source: sourceLocationSchema,
  }),
  ApiOperation.seal.nocopy,
)

export type ServerApiInfo = Val<
  'ServerApiInfo',
  { title: string; version: string; description: string }
>
export const ServerApiInfo = Val.companion<ServerApiInfo>().build()
const serverApiInfoSchema = sealSchema(
  v.object({
    title: v.string(),
    version: v.string(),
    description: v.string(),
  }),
  ServerApiInfo.seal.nocopy,
)

export type ServerReferenceModel = Val<
  'ServerReferenceModel',
  {
    schemaVersion: 1
    api: ServerApiInfo
    operations: ApiOperation[]
  }
>
export const ServerReferenceModel = Val.companion<ServerReferenceModel>()
  .implAssoc(() => ({
    fromRaw: (
      value: unknown,
      context: string,
    ): Result.Result<ServerReferenceModel, ModelParseError> =>
      parseModel(serverReferenceModelSchema, value, context),
  }))
  .build()

const serverReferenceModelSchema: v.GenericSchema<unknown, ServerReferenceModel> = sealSchema(
  v.object({
    schemaVersion: v.literal(1),
    api: serverApiInfoSchema,
    operations: v.array(apiOperationSchema),
  }),
  ServerReferenceModel.seal.nocopy,
)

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

export type PluginField = Val<
  'PluginField',
  {
    name: string
    type: string
    title: string
    required: boolean
    secret: boolean
    defaultValue: string | undefined
    help: string | undefined
    warning: string | undefined
    choices: string[] | undefined
  }
>
export const PluginField = Val.companion<PluginField>().build()
const pluginFieldSchema = sealSchema(
  v.object({
    name: v.string(),
    type: v.string(),
    title: v.string(),
    required: v.boolean(),
    secret: v.boolean(),
    defaultValue: optionalField(v.string()),
    help: optionalField(v.string()),
    warning: optionalField(v.string()),
    choices: optionalField(v.array(v.string())),
  }),
  PluginField.seal.nocopy,
)

export type PluginReference = Val<
  'PluginReference',
  {
    type: string
    displayName: string
    description: string
    version: string | undefined
    capabilities: string[]
    webhook: boolean
    config: PluginField[]
    options: PluginField[]
    source: SourceLocation
  }
>
export const PluginReference = Val.companion<PluginReference>().build()
const pluginReferenceSchema = sealSchema(
  v.object({
    type: v.string(),
    displayName: v.string(),
    description: v.string(),
    version: optionalField(v.string()),
    capabilities: v.array(v.string()),
    webhook: v.boolean(),
    config: v.array(pluginFieldSchema),
    options: v.array(pluginFieldSchema),
    source: sourceLocationSchema,
  }),
  PluginReference.seal.nocopy,
)

export type PluginsReferenceModel = Val<
  'PluginsReferenceModel',
  {
    schemaVersion: 1
    plugins: PluginReference[]
  }
>
export const PluginsReferenceModel = Val.companion<PluginsReferenceModel>()
  .implAssoc(() => ({
    fromRaw: (
      value: unknown,
      context: string,
    ): Result.Result<PluginsReferenceModel, ModelParseError> =>
      parseModel(pluginsReferenceModelSchema, value, context),
  }))
  .build()

const pluginsReferenceModelSchema: v.GenericSchema<unknown, PluginsReferenceModel> = sealSchema(
  v.object({
    schemaVersion: v.literal(1),
    plugins: v.array(pluginReferenceSchema),
  }),
  PluginsReferenceModel.seal.nocopy,
)

const serverDocsChannelValues = v.picklist(['development', 'beta', 'stable'])
export type ServerDocsChannel = Val<'ServerDocsChannel', 'development' | 'beta' | 'stable'>
export const ServerDocsChannel = Val.companion<ServerDocsChannel>().build()
const serverDocsChannelSchema = sealSchema(serverDocsChannelValues, ServerDocsChannel.seal)

export type ServerGuideArtifact = Val<
  'ServerGuideArtifact',
  {
    id: string
    title: string
    description: string
    locale: 'en' | 'ja'
    canonicalLocale: 'en' | 'ja'
    slug: string
    status: string
    audience: string
    owner: string
    related: string[]
    file: string
    body: string
  }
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
  .build()
const serverGuideArtifactSchema = sealSchema(
  v.object({
    id: v.string(),
    title: v.string(),
    description: v.string(),
    locale: localeSchema,
    canonicalLocale: localeSchema,
    slug: v.string(),
    status: v.string(),
    audience: v.string(),
    owner: v.string(),
    related: v.array(v.string()),
    file: v.string(),
    body: v.string(),
  }),
  ServerGuideArtifact.seal.nocopy,
)

const repositoryDocumentOwnerValues = v.picklist(['project', 'library', 'cli', 'server', 'editor'])
export type RepositoryDocumentOwner = Val<
  'RepositoryDocumentOwner',
  'project' | 'library' | 'cli' | 'server' | 'editor'
>
export const RepositoryDocumentOwner = Val.companion<RepositoryDocumentOwner>().build()
export const repositoryDocumentOwnerSchema = sealSchema(
  repositoryDocumentOwnerValues,
  RepositoryDocumentOwner.seal,
)

const repositoryDocumentKindValues = v.picklist(['overview', 'guide', 'reference', 'policy'])
export type RepositoryDocumentKind = Val<
  'RepositoryDocumentKind',
  'overview' | 'guide' | 'reference' | 'policy'
>
export const RepositoryDocumentKind = Val.companion<RepositoryDocumentKind>().build()
export const repositoryDocumentKindSchema = sealSchema(
  repositoryDocumentKindValues,
  RepositoryDocumentKind.seal,
)

const repositoryDocumentAudienceValues = v.picklist(['user', 'developer', 'maintainer'])
export type RepositoryDocumentAudience = Val<
  'RepositoryDocumentAudience',
  'user' | 'developer' | 'maintainer'
>
export const RepositoryDocumentAudience = Val.companion<RepositoryDocumentAudience>().build()
export const repositoryDocumentAudienceSchema = sealSchema(
  repositoryDocumentAudienceValues,
  RepositoryDocumentAudience.seal,
)

const repositoryDocumentPublicationValues = v.picklist(['public', 'unlisted', 'private'])
export type RepositoryDocumentPublication = Val<
  'RepositoryDocumentPublication',
  'public' | 'unlisted' | 'private'
>
export const RepositoryDocumentPublication = Val.companion<RepositoryDocumentPublication>().build()
export const repositoryDocumentPublicationSchema = sealSchema(
  repositoryDocumentPublicationValues,
  RepositoryDocumentPublication.seal,
)

export type RepositoryDocumentSource = Val<
  'RepositoryDocumentSource',
  {
    locale: 'en' | 'ja'
    file: string
    body: string
  }
>
export const RepositoryDocumentSource = Val.companion<RepositoryDocumentSource>().build()
const repositoryDocumentSourceSchema = sealSchema(
  v.object({
    locale: localeSchema,
    file: v.string(),
    body: v.string(),
  }),
  RepositoryDocumentSource.seal.nocopy,
)

export type LocalizedText = Val<
  'LocalizedText',
  {
    en: string | undefined
    ja: string | undefined
  }
>
export const LocalizedText = Val.companion<LocalizedText>().build()
const localizedTextSchema = sealSchema(
  v.object({
    en: optionalField(v.string()),
    ja: optionalField(v.string()),
  }),
  LocalizedText.seal.nocopy,
)

export type LocalizedSources = Val<
  'LocalizedSources',
  {
    en: RepositoryDocumentSource | undefined
    ja: RepositoryDocumentSource | undefined
  }
>
export const LocalizedSources = Val.companion<LocalizedSources>()
  .impl(() => ({
    all: (sources): readonly RepositoryDocumentSource[] =>
      [sources.en, sources.ja].filter(
        (source): source is RepositoryDocumentSource => source !== undefined,
      ),
  }))
  .build()
const localizedSourcesSchema = sealSchema(
  v.object({
    en: optionalField(repositoryDocumentSourceSchema),
    ja: optionalField(repositoryDocumentSourceSchema),
  }),
  LocalizedSources.seal.nocopy,
)

export type RepositoryPage = Val<
  'RepositoryPage',
  {
    id: string
    owner: RepositoryDocumentOwner
    route: string
    kind: RepositoryDocumentKind
    audience: RepositoryDocumentAudience
    publication: RepositoryDocumentPublication
    searchable: boolean
    canonicalLocale: 'en' | 'ja'
    title: LocalizedText
    description: LocalizedText
    sources: LocalizedSources
  }
>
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
  .implAssoc(() => ({
    fromRaw: (value: unknown, context: string): Result.Result<RepositoryPage, ModelParseError> =>
      parseModel(repositoryPageSchema, value, context),
  }))
  .build()

const repositoryPageSchema: v.GenericSchema<unknown, RepositoryPage> = sealSchema(
  v.object({
    id: v.string(),
    owner: repositoryDocumentOwnerSchema,
    route: v.string(),
    kind: repositoryDocumentKindSchema,
    audience: repositoryDocumentAudienceSchema,
    publication: repositoryDocumentPublicationSchema,
    searchable: v.boolean(),
    canonicalLocale: localeSchema,
    title: localizedTextSchema,
    description: localizedTextSchema,
    sources: localizedSourcesSchema,
  }),
  RepositoryPage.seal.nocopy,
)

export type RepositoryDocsModel = Val<
  'RepositoryDocsModel',
  {
    sourceCommit: string
    pages: RepositoryPage[]
  }
>
export const RepositoryDocsModel = Val.companion<RepositoryDocsModel>().build()

export type ArtifactNavigationLink = Val<'ArtifactNavigationLink', { label: string; href: string }>
export const ArtifactNavigationLink = Val.companion<ArtifactNavigationLink>().build()
const artifactNavigationLinkSchema = sealSchema(
  v.object({ label: v.string(), href: v.string() }),
  ArtifactNavigationLink.seal.nocopy,
)

export type ArtifactNavigationItem = Enum<
  'ArtifactNavigationItem',
  {
    Link: { href: string }
    Group: { links: ArtifactNavigationLink[] }
  },
  { label: string }
>
export const ArtifactNavigationItem = Enum.companion<ArtifactNavigationItem>().build()
const artifactNavigationItemSchema = v.union([
  sealSchema(
    v.object({ label: v.string(), href: v.string() }),
    ArtifactNavigationItem.Link.create.nocopy,
  ),
  sealSchema(
    v.object({ label: v.string(), links: v.array(artifactNavigationLinkSchema) }),
    ArtifactNavigationItem.Group.create.nocopy,
  ),
])

export type ArtifactNavigation = Val<
  'ArtifactNavigation',
  {
    en: ArtifactNavigationItem[]
    ja: ArtifactNavigationItem[]
  }
>
export const ArtifactNavigation = Val.companion<ArtifactNavigation>()
  .implAssoc(() => ({
    fromRaw: (
      value: unknown,
      context: string,
    ): Result.Result<ArtifactNavigation, ModelParseError> =>
      parseModel(artifactNavigationSchema, value, context),
  }))
  .build()

const artifactNavigationSchema: v.GenericSchema<unknown, ArtifactNavigation> = sealSchema(
  v.object({
    en: v.array(artifactNavigationItemSchema),
    ja: v.array(artifactNavigationItemSchema),
  }),
  ArtifactNavigation.seal.nocopy,
)

export type ServerDocsRelease = Val<
  'ServerDocsRelease',
  {
    version: string
    productVersion: string
    channel: ServerDocsChannel
    tag: string | null
    sourceCommit: string
  }
>
export const ServerDocsRelease = Val.companion<ServerDocsRelease>().build()
const serverDocsReleaseSchema = sealSchema(
  v.object({
    version: v.string(),
    productVersion: v.string(),
    channel: serverDocsChannelSchema,
    tag: v.nullable(v.string()),
    sourceCommit: v.string(),
  }),
  ServerDocsRelease.seal.nocopy,
)

export type ServerDocsReferences = Val<
  'ServerDocsReferences',
  {
    api: ServerReferenceModel
    plugins: PluginsReferenceModel
  }
>
export const ServerDocsReferences = Val.companion<ServerDocsReferences>().build()
const serverDocsReferencesSchema = sealSchema(
  v.object({
    api: serverReferenceModelSchema,
    plugins: pluginsReferenceModelSchema,
  }),
  ServerDocsReferences.seal.nocopy,
)

export type ArtifactIntegrityInputs = Val.Record<'ArtifactIntegrityInputs', string, string>
export const ArtifactIntegrityInputs = Val.Record.companion<ArtifactIntegrityInputs>().build()
const artifactIntegrityInputsSchema = v.pipe(
  v.record(v.string(), v.string()),
  v.transform((record) => ArtifactIntegrityInputs.fromEntries(Object.entries(record))),
)

export type ArtifactIntegrity = Val<
  'ArtifactIntegrity',
  {
    algorithm: 'sha256'
    inputs: ArtifactIntegrityInputs
    contentDigest: string
  }
>
export const ArtifactIntegrity = Val.companion<ArtifactIntegrity>().build()
const artifactIntegritySchema = sealSchema(
  v.object({
    algorithm: v.literal('sha256'),
    inputs: artifactIntegrityInputsSchema,
    contentDigest: v.string(),
  }),
  ArtifactIntegrity.seal.nocopy,
)

export type ServerDocsArtifact = Val<
  'ServerDocsArtifact',
  {
    schemaVersion: 2
    product: 'server'
    release: ServerDocsRelease
    references: ServerDocsReferences
    guides: ServerGuideArtifact[]
    pages: RepositoryPage[]
    navigation: ArtifactNavigation | undefined
    integrity: ArtifactIntegrity
  }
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
  .build()
const serverDocsArtifactSchema = sealSchema(
  v.object({
    schemaVersion: v.literal(2),
    product: v.literal('server'),
    release: serverDocsReleaseSchema,
    references: serverDocsReferencesSchema,
    guides: v.array(serverGuideArtifactSchema),
    pages: v.array(repositoryPageSchema),
    navigation: optionalField(artifactNavigationSchema),
    integrity: artifactIntegritySchema,
  }),
  ServerDocsArtifact.seal.nocopy,
)

export type ServerVersionAliases = Val<
  'ServerVersionAliases',
  {
    latest: string | undefined
    beta: string | undefined
    next: string | undefined
  }
>
export const ServerVersionAliases = Val.companion<ServerVersionAliases>().build()
const serverVersionAliasesSchema = sealSchema(
  v.object({
    latest: optionalField(v.string()),
    beta: optionalField(v.string()),
    next: optionalField(v.string()),
  }),
  ServerVersionAliases.seal.nocopy,
)

export type ServerVersionsModel = Val<
  'ServerVersionsModel',
  {
    schemaVersion: 1
    aliases: ServerVersionAliases
    versions: ServerDocsArtifact[]
  }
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
  .implAssoc(() => ({
    fromRaw: (
      value: unknown,
      context: string,
    ): Result.Result<ServerVersionsModel, ModelParseError> =>
      parseModel(serverVersionsModelSchema, value, context),
  }))
  .build()

const serverVersionsModelSchema: v.GenericSchema<unknown, ServerVersionsModel> = sealSchema(
  v.object({
    schemaVersion: v.literal(1),
    aliases: serverVersionAliasesSchema,
    versions: v.array(serverDocsArtifactSchema),
  }),
  ServerVersionsModel.seal.nocopy,
)
