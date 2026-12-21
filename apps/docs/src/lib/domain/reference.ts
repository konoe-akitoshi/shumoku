import type { Result } from '@praha/byethrow'
import * as v from 'valibot'
import { Val } from 'valof'
import { type SchemaParseError, optionalField, parseWithContext } from '#lib/shared/valibot.js'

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
    fromRaw: (value: unknown, context: string): Result.Result<PackageInfo, SchemaParseError> =>
      parseWithContext(PackageInfo.schema(), value, context),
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
    ): Result.Result<ServerReferenceModel, SchemaParseError> =>
      parseWithContext(ServerReferenceModel.schema(), value, context),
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
    ): Result.Result<PluginsReferenceModel, SchemaParseError> =>
      parseWithContext(PluginsReferenceModel.schema(), value, context),
  }))
  .build()
