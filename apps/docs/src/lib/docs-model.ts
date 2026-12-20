import { readFile } from 'node:fs/promises'
// Shared generated-content contract and loaders; no dependency on the docs app.
import path from 'node:path'
import { Result } from '@praha/byethrow'
import { ErrorFactory } from '@praha/error-factory'
import { flow } from '@shumoku/utils'
import * as v from 'valibot'
import { Enum, Val } from 'valof'

export class ModelParseError extends ErrorFactory({
  name: 'ModelParseError',
  message: ({ context, details }) => `${context}: ${details}`,
  fields: ErrorFactory.fields<{ context: string; details: string }>(),
}) {}

export class ModelReadError extends ErrorFactory({
  name: 'ModelReadError',
  message: ({ filePath }) => `Failed to read model file: ${filePath}`,
  fields: ErrorFactory.fields<{ filePath: string }>(),
}) {}

export class ModelJsonError extends ErrorFactory({
  name: 'ModelJsonError',
  message: ({ filePath }) => `Invalid JSON in model file: ${filePath}`,
  fields: ErrorFactory.fields<{ filePath: string }>(),
}) {}

export class InvalidRepositoryValueError extends ErrorFactory({
  name: 'InvalidRepositoryValueError',
  message: ({ context }) => `${context} is invalid`,
  fields: ErrorFactory.fields<{ context: string }>(),
}) {}

export type ModelLoadError = ModelReadError | ModelJsonError | ModelParseError

function optionalField<const T extends v.GenericSchema>(schema: T) {
  return v.optional(schema, () => undefined)
}

function sealSchema<TInput, TVal>(
  schema: v.GenericSchema<unknown, TInput>,
  seal: (value: TInput) => TVal,
) {
  return v.pipe(
    schema,
    v.transform((value) => seal(value)),
  )
}

function parseModel<T>(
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

async function readJsonFile(
  filePath: string,
): Result.ResultAsync<unknown, ModelReadError | ModelJsonError> {
  const text = await Result.try({
    try: () => readFile(filePath, 'utf8'),
    catch: (cause) => new ModelReadError({ filePath, cause }),
  })
  if (Result.isFailure(text)) return text

  return Result.try({
    try: () => JSON.parse(text.value) as unknown,
    catch: (cause) => new ModelJsonError({ filePath, cause }),
  })
}

const localeSchema = v.picklist(['en', 'ja'])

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
const lineSourceLocationSchema = sealSchema(
  v.object({ file: v.string(), line: v.number(), url: v.string() }),
  LineSourceLocation.seal.nocopy,
)

export type PackageInfo = Val<'PackageInfo', { name: string; version: string }>
export const PackageInfo = Val.companion<PackageInfo>().build()
function packageInfoSchema(versionOverride: string | undefined) {
  return v.pipe(
    v.object({
      name: v.string(),
      version: versionOverride === undefined ? v.string() : v.optional(v.string(), versionOverride),
    }),
    v.transform(({ name, version }) =>
      PackageInfo.seal.nocopy({ name, version: versionOverride ?? version }),
    ),
  )
}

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
const referenceParameterSchema = sealSchema(
  v.object({
    name: v.string(),
    type: v.string(),
    description: v.string(),
    optional: v.boolean(),
    defaultValue: optionalField(v.string()),
  }),
  ReferenceParameter.seal.nocopy,
)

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
const referenceSymbolSchema = sealSchema(
  v.object({
    id: v.string(),
    name: v.string(),
    kind: v.literal('function'),
    summary: v.string(),
    signature: v.string(),
    parameters: v.array(referenceParameterSchema),
    returns: v.string(),
    source: lineSourceLocationSchema,
  }),
  ReferenceSymbol.seal.nocopy,
)

export type PackageReferenceModel = Val<
  'PackageReferenceModel',
  {
    schemaVersion: 1
    package: PackageInfo
    symbols: ReferenceSymbol[]
  }
>
export const PackageReferenceModel = Val.companion<PackageReferenceModel>()
  .implAssoc(({ seal }) => ({
    fromRaw: (value: unknown, context: string, versionOverride: string | undefined) =>
      parseModel(
        sealSchema(
          v.object({
            schemaVersion: v.literal(1),
            package: packageInfoSchema(versionOverride),
            symbols: v.array(referenceSymbolSchema),
          }),
          seal.nocopy,
        ),
        value,
        context,
      ),
  }))
  .build()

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
export const CliOption = Val.companion<CliOption>().build()
const cliOptionSchema = sealSchema(
  v.object({
    name: v.string(),
    short: optionalField(v.string()),
    type: v.picklist(['string', 'boolean']),
    valueName: optionalField(v.string()),
    description: v.string(),
    defaultValue: optionalField(v.union([v.string(), v.boolean()])),
    choices: optionalField(v.array(v.string())),
    group: v.picklist(['output', 'other']),
  }),
  CliOption.seal.nocopy,
)

export type CliCommandInput = Val<'CliCommandInput', { name: string; description: string[] }>
export const CliCommandInput = Val.companion<CliCommandInput>().build()
const cliCommandInputSchema = sealSchema(
  v.object({
    name: v.string(),
    description: v.array(v.string()),
  }),
  CliCommandInput.seal.nocopy,
)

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
const cliCommandSchema = sealSchema(
  v.object({
    name: v.string(),
    summary: v.string(),
    usage: v.string(),
    input: cliCommandInputSchema,
    options: v.array(cliOptionSchema),
    examples: v.array(v.string()),
  }),
  CliCommand.seal.nocopy,
)

export type CliReferenceModel = Val<
  'CliReferenceModel',
  {
    schemaVersion: 1
    package: PackageInfo
    commands: CliCommand[]
    source: SourceLocation
  }
>
export const CliReferenceModel = Val.companion<CliReferenceModel>()
  .implAssoc(({ seal }) => ({
    fromRaw: (value: unknown, context: string, versionOverride: string | undefined) =>
      parseModel(
        sealSchema(
          v.object({
            schemaVersion: v.literal(1),
            package: packageInfoSchema(versionOverride),
            commands: v.array(cliCommandSchema),
            source: sourceLocationSchema,
          }),
          seal.nocopy,
        ),
        value,
        context,
      ),
  }))
  .build()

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
const yamlReferenceFieldSchema = sealSchema(
  v.object({
    name: v.string(),
    type: v.string(),
    description: v.string(),
    required: v.boolean(),
    values: optionalField(v.array(v.string())),
  }),
  YamlReferenceField.seal.nocopy,
)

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
const yamlReferenceSectionSchema = sealSchema(
  v.object({
    id: v.string(),
    title: v.string(),
    description: v.string(),
    fields: v.array(yamlReferenceFieldSchema),
  }),
  YamlReferenceSection.seal.nocopy,
)

export type YamlReferenceExample = Val<'YamlReferenceExample', { file: string; contents: string }>
export const YamlReferenceExample = Val.companion<YamlReferenceExample>().build()
const yamlReferenceExampleSchema = sealSchema(
  v.object({
    file: v.string(),
    contents: v.string(),
  }),
  YamlReferenceExample.seal.nocopy,
)

export type YamlReferenceModel = Val<
  'YamlReferenceModel',
  {
    schemaVersion: 2
    title: string
    /** What the YAML says, from the input model's own description. */
    description: string
    sections: YamlReferenceSection[]
    example: YamlReferenceExample
    source: SourceLocation
  }
>
export const YamlReferenceModel = Val.companion<YamlReferenceModel>()
  .implAssoc(() => ({
    fromRaw: (
      value: unknown,
      context: string,
    ): Result.Result<YamlReferenceModel, ModelParseError> =>
      parseModel(yamlReferenceModelSchema, value, context),
  }))
  .build()

const yamlReferenceModelSchema: v.GenericSchema<unknown, YamlReferenceModel> = sealSchema(
  v.object({
    schemaVersion: v.literal(2),
    title: v.string(),
    description: v.string(),
    sections: v.array(yamlReferenceSectionSchema),
    example: yamlReferenceExampleSchema,
    source: sourceLocationSchema,
  }),
  YamlReferenceModel.seal.nocopy,
)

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
export const ServerGuideArtifact = Val.companion<ServerGuideArtifact>().build()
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
export const RepositoryDocumentOwner = Val.companion<RepositoryDocumentOwner>()
  .implAssoc(({ seal }) => ({
    fromRaw: (
      value: unknown,
      context: string,
    ): Result.Result<RepositoryDocumentOwner, InvalidRepositoryValueError> => {
      if (!v.is(repositoryDocumentOwnerValues, value)) {
        return Result.fail(new InvalidRepositoryValueError({ context }))
      }

      return Result.succeed(seal(value))
    },
  }))
  .build()
const repositoryDocumentOwnerSchema = sealSchema(
  repositoryDocumentOwnerValues,
  RepositoryDocumentOwner.seal,
)

const repositoryDocumentKindValues = v.picklist(['overview', 'guide', 'reference', 'policy'])
export type RepositoryDocumentKind = Val<
  'RepositoryDocumentKind',
  'overview' | 'guide' | 'reference' | 'policy'
>
export const RepositoryDocumentKind = Val.companion<RepositoryDocumentKind>()
  .implAssoc(({ seal }) => ({
    fromRaw: (
      value: unknown,
      context: string,
    ): Result.Result<RepositoryDocumentKind, InvalidRepositoryValueError> => {
      if (!v.is(repositoryDocumentKindValues, value)) {
        return Result.fail(new InvalidRepositoryValueError({ context }))
      }

      return Result.succeed(seal(value))
    },
  }))
  .build()
const repositoryDocumentKindSchema = sealSchema(
  repositoryDocumentKindValues,
  RepositoryDocumentKind.seal,
)

const repositoryDocumentAudienceValues = v.picklist(['user', 'developer', 'maintainer'])
export type RepositoryDocumentAudience = Val<
  'RepositoryDocumentAudience',
  'user' | 'developer' | 'maintainer'
>
export const RepositoryDocumentAudience = Val.companion<RepositoryDocumentAudience>()
  .implAssoc(({ seal }) => ({
    fromRaw: (
      value: unknown,
      context: string,
    ): Result.Result<RepositoryDocumentAudience, InvalidRepositoryValueError> => {
      if (!v.is(repositoryDocumentAudienceValues, value)) {
        return Result.fail(new InvalidRepositoryValueError({ context }))
      }

      return Result.succeed(seal(value))
    },
  }))
  .build()
const repositoryDocumentAudienceSchema = sealSchema(
  repositoryDocumentAudienceValues,
  RepositoryDocumentAudience.seal,
)

const repositoryDocumentPublicationValues = v.picklist(['public', 'unlisted', 'private'])
export type RepositoryDocumentPublication = Val<
  'RepositoryDocumentPublication',
  'public' | 'unlisted' | 'private'
>
export const RepositoryDocumentPublication = Val.companion<RepositoryDocumentPublication>()
  .implAssoc(({ seal }) => ({
    fromRaw: (
      value: unknown,
      context: string,
    ): Result.Result<RepositoryDocumentPublication, InvalidRepositoryValueError> => {
      if (!v.is(repositoryDocumentPublicationValues, value)) {
        return Result.fail(new InvalidRepositoryValueError({ context }))
      }

      return Result.succeed(seal(value))
    },
  }))
  .build()
const repositoryDocumentPublicationSchema = sealSchema(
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
export const ServerDocsArtifact = Val.companion<ServerDocsArtifact>().build()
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

const packageManifestSchema = v.object({ version: v.string() })

// The committed references leave out package versions, which the release pull request bumps
// without regenerating them. The site reads the version from package.json at build time.
function packageVersion(packageDirectory: string): Result.ResultAsync<string, ModelLoadError> {
  const manifestPath = path.resolve('../..', packageDirectory, 'package.json')

  return flow(
    readJsonFile(manifestPath),
    Result.andThen((manifest) => parseModel(packageManifestSchema, manifest, manifestPath)),
    Result.map(({ version }) => version),
  )
}

export async function loadCoreReference(): Result.ResultAsync<
  PackageReferenceModel,
  ModelLoadError
> {
  const modelPath = path.resolve('references/core.json')
  const [raw, version] = await Promise.all([
    readJsonFile(modelPath),
    packageVersion('libs/@shumoku/renderer'),
  ])
  if (Result.isFailure(raw)) return raw
  if (Result.isFailure(version)) return version

  return PackageReferenceModel.fromRaw(raw.value, modelPath, version.value)
}

export function loadServerReference(): Result.ResultAsync<ServerReferenceModel, ModelLoadError> {
  const modelPath = path.resolve('references/server.json')

  return flow(
    readJsonFile(modelPath),
    Result.andThen((raw) => ServerReferenceModel.fromRaw(raw, modelPath)),
  )
}

export async function loadCliReference(): Result.ResultAsync<CliReferenceModel, ModelLoadError> {
  const modelPath = path.resolve('references/cli.json')
  const [raw, version] = await Promise.all([readJsonFile(modelPath), packageVersion('apps/cli')])
  if (Result.isFailure(raw)) return raw
  if (Result.isFailure(version)) return version

  return CliReferenceModel.fromRaw(raw.value, modelPath, version.value)
}

export function loadYamlReference(): Result.ResultAsync<YamlReferenceModel, ModelLoadError> {
  const modelPath = path.resolve('references/yaml.json')

  return flow(
    readJsonFile(modelPath),
    Result.andThen((raw) => YamlReferenceModel.fromRaw(raw, modelPath)),
  )
}

export function loadPluginsReference(): Result.ResultAsync<PluginsReferenceModel, ModelLoadError> {
  const modelPath = path.resolve('references/plugins.json')

  return flow(
    readJsonFile(modelPath),
    Result.andThen((raw) => PluginsReferenceModel.fromRaw(raw, modelPath)),
  )
}

export function loadServerVersions(): Result.ResultAsync<ServerVersionsModel, ModelLoadError> {
  const modelPath = path.resolve('.generated/server-versions.json')

  return flow(
    readJsonFile(modelPath),
    Result.andThen((raw) => ServerVersionsModel.fromRaw(raw, modelPath)),
  )
}
