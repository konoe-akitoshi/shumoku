import { type } from 'arktype'
import { schema, Val } from 'valof'
import { optionalField, parse, unwrap, valSchema } from '#lib/shared/schema.ts'

const PackageInfoSchema = type({ name: 'string', version: 'string' })
export type PackageInfo = Val<'PackageInfo', typeof PackageInfoSchema.infer>
export const PackageInfo = Val.companion<PackageInfo>()
  .use(schema(PackageInfoSchema, unwrap))
  .implAssoc(({ seal }) => ({
    parse: (value: unknown, context: string | undefined): PackageInfo =>
      seal(parse(PackageInfoSchema, value, context)),
  }))
  .build()

const ReferenceSymbolSchema = type({
  id: 'string',
  name: 'string',
  kind: "'function'",
  summary: 'string',
  signature: 'string',
  parameters: type({
    name: 'string',
    type: 'string',
    description: 'string',
    optional: 'boolean',
    defaultValue: optionalField(type('string')),
  }).array(),
  returns: 'string',
  source: { file: 'string', line: 'number', url: 'string' },
})
export type ReferenceSymbol = Val<'ReferenceSymbol', typeof ReferenceSymbolSchema.infer>
export const ReferenceSymbol = Val.companion<ReferenceSymbol>()
  .use(schema(ReferenceSymbolSchema, unwrap))
  .build()

const PackageReferenceModelSchema = type({
  package: valSchema(PackageInfoSchema, PackageInfo),
  symbols: valSchema(ReferenceSymbolSchema, ReferenceSymbol).array(),
})
export type PackageReferenceModel = Val<
  'PackageReferenceModel',
  typeof PackageReferenceModelSchema.infer
>
export const PackageReferenceModel = Val.companion<PackageReferenceModel>()
  .use(schema(PackageReferenceModelSchema, unwrap))
  .build()

const ApiOperationSchema = type({
  id: 'string',
  method: 'string',
  path: 'string',
  summary: 'string',
  tags: 'string[]',
  authentication: 'string[]',
  requestBody: optionalField(
    type({ required: 'boolean', contentTypes: 'string[]', schema: 'string' }),
  ),
  responses: type({
    status: 'string',
    description: 'string',
    schema: optionalField(type('string')),
  }).array(),
  source: { file: 'string', url: 'string' },
})
export type ApiOperation = Val<'ApiOperation', typeof ApiOperationSchema.infer>
export const ApiOperation = Val.companion<ApiOperation>()
  .use(schema(ApiOperationSchema, unwrap))
  .build()

export const ServerReferenceModelSchema = type({
  schemaVersion: '1',
  api: { title: 'string', version: 'string', description: 'string' },
  operations: valSchema(ApiOperationSchema, ApiOperation).array(),
})
export type ServerReferenceModel = Val<
  'ServerReferenceModel',
  typeof ServerReferenceModelSchema.infer
>
export const ServerReferenceModel = Val.companion<ServerReferenceModel>()
  .use(schema(ServerReferenceModelSchema, unwrap))
  .build()

const CliOptionSchema = type({
  name: 'string',
  short: optionalField(type('string')),
  type: "'string' | 'boolean'",
  valueName: optionalField(type('string')),
  description: 'string',
  defaultValue: optionalField(type('string | boolean')),
  choices: optionalField(type('string[]')),
  group: "'output' | 'other'",
})
export type CliOption = Val<'CliOption', typeof CliOptionSchema.infer>
export const CliOption = Val.companion<CliOption>()
  .use(schema(CliOptionSchema, unwrap))
  .impl(() => ({
    label: ({ name, short, valueName }): string => {
      const long = `--${name}${valueName ? ` <${valueName}>` : ''}`

      return short ? `-${short}, ${long}` : long
    },
  }))
  .build()

const CliCommandSchema = type({
  name: 'string',
  summary: 'string',
  usage: 'string',
  input: { name: 'string', description: 'string[]' },
  options: valSchema(CliOptionSchema, CliOption).array(),
  examples: 'string[]',
})
export type CliCommand = Val<'CliCommand', typeof CliCommandSchema.infer>
export const CliCommand = Val.companion<CliCommand>().use(schema(CliCommandSchema, unwrap)).build()

const CliReferenceModelSchema = type({
  package: valSchema(PackageInfoSchema, PackageInfo),
  commands: valSchema(CliCommandSchema, CliCommand).array(),
  source: { file: 'string', url: 'string' },
})
export type CliReferenceModel = Val<'CliReferenceModel', typeof CliReferenceModelSchema.infer>
export const CliReferenceModel = Val.companion<CliReferenceModel>()
  .use(schema(CliReferenceModelSchema, unwrap))
  .build()

const YamlReferenceModelSchema = type({
  title: 'string',
  /** What the YAML says, from the input model's own description. */
  description: 'string',
  sections: type({
    id: 'string',
    title: 'string',
    description: 'string',
    fields: type({
      name: 'string',
      type: 'string',
      description: 'string',
      required: 'boolean',
      values: optionalField(type('string[]')),
    }).array(),
  }).array(),
  example: { file: 'string', contents: 'string' },
  source: { file: 'string', url: 'string' },
})
export type YamlReferenceModel = Val<'YamlReferenceModel', typeof YamlReferenceModelSchema.infer>
export const YamlReferenceModel = Val.companion<YamlReferenceModel>()
  .use(schema(YamlReferenceModelSchema, unwrap))
  .build()

const PluginFieldSchema = type({
  name: 'string',
  type: 'string',
  title: 'string',
  required: 'boolean',
  secret: 'boolean',
  defaultValue: optionalField(type('string')),
  help: optionalField(type('string')),
  warning: optionalField(type('string')),
  choices: optionalField(type('string[]')),
})

const PluginReferenceSchema = type({
  type: 'string',
  displayName: 'string',
  description: 'string',
  version: optionalField(type('string')),
  capabilities: 'string[]',
  webhook: 'boolean',
  config: PluginFieldSchema.array(),
  options: PluginFieldSchema.array(),
  source: { file: 'string', url: 'string' },
})
export type PluginReference = Val<'PluginReference', typeof PluginReferenceSchema.infer>
export const PluginReference = Val.companion<PluginReference>()
  .use(schema(PluginReferenceSchema, unwrap))
  .build()

export const PluginsReferenceModelSchema = type({
  schemaVersion: '1',
  plugins: valSchema(PluginReferenceSchema, PluginReference).array(),
})
export type PluginsReferenceModel = Val<
  'PluginsReferenceModel',
  typeof PluginsReferenceModelSchema.infer
>
export const PluginsReferenceModel = Val.companion<PluginsReferenceModel>()
  .use(schema(PluginsReferenceModelSchema, unwrap))
  .build()
