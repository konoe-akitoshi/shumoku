import { type Result } from '@praha/byethrow'
import * as v from 'valibot'
import { Val } from 'valof'
import {
  optionalField,
  parseWithContext,
  schemaFrom,
  type SchemaParseError,
  sealWith,
} from '#lib/shared/valibot.ts'

const PackageInfoSchema = v.object({ name: v.string(), version: v.string() })
export type PackageInfo = Val<'PackageInfo', v.InferOutput<typeof PackageInfoSchema>>
export const PackageInfo = Val.companion<PackageInfo>()
  .implSeal(sealWith(PackageInfoSchema, 'PackageInfo'))
  .implAssoc(({ seal }) => ({
    fromRaw: (value: unknown, context: string): Result.Result<PackageInfo, SchemaParseError> =>
      parseWithContext(schemaFrom(seal), value, context),
  }))
  .build()

const ReferenceSymbolSchema = v.object({
  id: v.string(),
  name: v.string(),
  kind: v.literal('function'),
  summary: v.string(),
  signature: v.string(),
  parameters: v.array(
    v.object({
      name: v.string(),
      type: v.string(),
      description: v.string(),
      optional: v.boolean(),
      defaultValue: optionalField(v.string()),
    }),
  ),
  returns: v.string(),
  source: v.object({ file: v.string(), line: v.number(), url: v.string() }),
})
export type ReferenceSymbol = Val<'ReferenceSymbol', v.InferOutput<typeof ReferenceSymbolSchema>>
export const ReferenceSymbol = Val.companion<ReferenceSymbol>()
  .implSeal(sealWith(ReferenceSymbolSchema, 'ReferenceSymbol'))
  .build()

const PackageReferenceModelSchema = v.object({
  package: schemaFrom(PackageInfo.seal),
  symbols: v.array(schemaFrom(ReferenceSymbol.seal)),
})
export type PackageReferenceModel = Val<
  'PackageReferenceModel',
  v.InferOutput<typeof PackageReferenceModelSchema>
>
export const PackageReferenceModel = Val.companion<PackageReferenceModel>()
  .implSeal(sealWith(PackageReferenceModelSchema, 'PackageReferenceModel'))
  .build()

const ApiOperationSchema = v.object({
  id: v.string(),
  method: v.string(),
  path: v.string(),
  summary: v.string(),
  tags: v.array(v.string()),
  authentication: v.array(v.string()),
  requestBody: optionalField(
    v.object({ required: v.boolean(), contentTypes: v.array(v.string()), schema: v.string() }),
  ),
  responses: v.array(
    v.object({ status: v.string(), description: v.string(), schema: optionalField(v.string()) }),
  ),
  source: v.object({ file: v.string(), url: v.string() }),
})
export type ApiOperation = Val<'ApiOperation', v.InferOutput<typeof ApiOperationSchema>>
export const ApiOperation = Val.companion<ApiOperation>()
  .implSeal(sealWith(ApiOperationSchema, 'ApiOperation'))
  .build()

const ServerReferenceModelSchema = v.object({
  schemaVersion: v.literal(1),
  api: v.object({ title: v.string(), version: v.string(), description: v.string() }),
  operations: v.array(schemaFrom(ApiOperation.seal)),
})
export type ServerReferenceModel = Val<
  'ServerReferenceModel',
  v.InferOutput<typeof ServerReferenceModelSchema>
>
export const ServerReferenceModel = Val.companion<ServerReferenceModel>()
  .implSeal(sealWith(ServerReferenceModelSchema, 'ServerReferenceModel'))
  .build()

const CliOptionSchema = v.object({
  name: v.string(),
  short: optionalField(v.string()),
  type: v.picklist(['string', 'boolean']),
  valueName: optionalField(v.string()),
  description: v.string(),
  defaultValue: optionalField(v.union([v.string(), v.boolean()])),
  choices: optionalField(v.array(v.string())),
  group: v.picklist(['output', 'other']),
})
export type CliOption = Val<'CliOption', v.InferOutput<typeof CliOptionSchema>>
export const CliOption = Val.companion<CliOption>()
  .implSeal(sealWith(CliOptionSchema, 'CliOption'))
  .impl(() => ({
    label: ({ name, short, valueName }): string => {
      const long = `--${name}${valueName ? ` <${valueName}>` : ''}`

      return short ? `-${short}, ${long}` : long
    },
  }))
  .build()

const CliCommandSchema = v.object({
  name: v.string(),
  summary: v.string(),
  usage: v.string(),
  input: v.object({ name: v.string(), description: v.array(v.string()) }),
  options: v.array(schemaFrom(CliOption.seal)),
  examples: v.array(v.string()),
})
export type CliCommand = Val<'CliCommand', v.InferOutput<typeof CliCommandSchema>>
export const CliCommand = Val.companion<CliCommand>()
  .implSeal(sealWith(CliCommandSchema, 'CliCommand'))
  .build()

const CliReferenceModelSchema = v.object({
  package: schemaFrom(PackageInfo.seal),
  commands: v.array(schemaFrom(CliCommand.seal)),
  source: v.object({ file: v.string(), url: v.string() }),
})
export type CliReferenceModel = Val<
  'CliReferenceModel',
  v.InferOutput<typeof CliReferenceModelSchema>
>
export const CliReferenceModel = Val.companion<CliReferenceModel>()
  .implSeal(sealWith(CliReferenceModelSchema, 'CliReferenceModel'))
  .build()

const YamlReferenceModelSchema = v.object({
  title: v.string(),
  /** What the YAML says, from the input model's own description. */
  description: v.string(),
  sections: v.array(
    v.object({
      id: v.string(),
      title: v.string(),
      description: v.string(),
      fields: v.array(
        v.object({
          name: v.string(),
          type: v.string(),
          description: v.string(),
          required: v.boolean(),
          values: optionalField(v.array(v.string())),
        }),
      ),
    }),
  ),
  example: v.object({ file: v.string(), contents: v.string() }),
  source: v.object({ file: v.string(), url: v.string() }),
})
export type YamlReferenceModel = Val<
  'YamlReferenceModel',
  v.InferOutput<typeof YamlReferenceModelSchema>
>
export const YamlReferenceModel = Val.companion<YamlReferenceModel>()
  .implSeal(sealWith(YamlReferenceModelSchema, 'YamlReferenceModel'))
  .build()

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

const PluginReferenceSchema = v.object({
  type: v.string(),
  displayName: v.string(),
  description: v.string(),
  version: optionalField(v.string()),
  capabilities: v.array(v.string()),
  webhook: v.boolean(),
  config: v.array(PluginFieldSchema),
  options: v.array(PluginFieldSchema),
  source: v.object({ file: v.string(), url: v.string() }),
})
export type PluginReference = Val<'PluginReference', v.InferOutput<typeof PluginReferenceSchema>>
export const PluginReference = Val.companion<PluginReference>()
  .implSeal(sealWith(PluginReferenceSchema, 'PluginReference'))
  .build()

const PluginsReferenceModelSchema = v.object({
  schemaVersion: v.literal(1),
  plugins: v.array(schemaFrom(PluginReference.seal)),
})
export type PluginsReferenceModel = Val<
  'PluginsReferenceModel',
  v.InferOutput<typeof PluginsReferenceModelSchema>
>
export const PluginsReferenceModel = Val.companion<PluginsReferenceModel>()
  .implSeal(sealWith(PluginsReferenceModelSchema, 'PluginsReferenceModel'))
  .build()
