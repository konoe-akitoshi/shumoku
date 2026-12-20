import { readFile } from 'node:fs/promises'
// Shared generated-content contract and loaders; no dependency on the docs app.
import path from 'node:path'
import { Enum, Val } from 'valof'

function asObject(value: unknown, context: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`${context} must be an object`)
  }
  return value as Record<string, unknown>
}

function asArray(value: unknown, context: string): unknown[] {
  if (!Array.isArray(value)) throw new Error(`${context} must be an array`)
  return value
}

function asString(value: unknown, context: string): string {
  if (typeof value !== 'string') throw new Error(`${context} must be a string`)
  return value
}

function asOptionalString(value: unknown, context: string): string | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'string') throw new Error(`${context} must be a string`)
  return value
}

function asOptionalStringArray(value: unknown, context: string): string[] | undefined {
  if (value === undefined) return undefined
  return asArray(value, context).map((item, i) => asString(item, `${context}[${i}]`))
}

function asBoolean(value: unknown, context: string): boolean {
  if (typeof value !== 'boolean') throw new Error(`${context} must be a boolean`)
  return value
}

function asNumber(value: unknown, context: string): number {
  if (typeof value !== 'number') throw new Error(`${context} must be a number`)
  return value
}

export type SourceLocation = Val<'SourceLocation', { file: string; url: string }>
export const SourceLocation = Val.companion<SourceLocation>()
  .implAssoc(({ seal }) => ({
    fromRaw: (value: unknown, context: string) => {
      const record = asObject(value, context)
      return seal({
        file: asString(record['file'], `${context}.file`),
        url: asString(record['url'], `${context}.url`),
      })
    },
  }))
  .build()

export type LineSourceLocation = Val<
  'LineSourceLocation',
  { file: string; line: number; url: string }
>
export const LineSourceLocation = Val.companion<LineSourceLocation>()
  .implAssoc(({ seal }) => ({
    fromRaw: (value: unknown, context: string) => {
      const record = asObject(value, context)
      return seal({
        file: asString(record['file'], `${context}.file`),
        line: asNumber(record['line'], `${context}.line`),
        url: asString(record['url'], `${context}.url`),
      })
    },
  }))
  .build()

export type PackageInfo = Val<'PackageInfo', { name: string; version: string }>
export const PackageInfo = Val.companion<PackageInfo>()
  .implAssoc(({ seal }) => ({
    fromRaw: (value: unknown, context: string, fallbackVersion: string | undefined) => {
      const record = asObject(value, context)
      return seal({
        name: asString(record['name'], `${context}.name`),
        version: fallbackVersion ?? asString(record['version'], `${context}.version`),
      })
    },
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
export const ReferenceParameter = Val.companion<ReferenceParameter>()
  .implAssoc(({ seal }) => ({
    fromRaw: (value: unknown, context: string) => {
      const record = asObject(value, context)
      return seal({
        name: asString(record['name'], `${context}.name`),
        type: asString(record['type'], `${context}.type`),
        description: asString(record['description'], `${context}.description`),
        optional: asBoolean(record['optional'], `${context}.optional`),
        defaultValue: asOptionalString(record['defaultValue'], `${context}.defaultValue`),
      })
    },
  }))
  .build()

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
export const ReferenceSymbol = Val.companion<ReferenceSymbol>()
  .implAssoc(({ seal }) => ({
    fromRaw: (value: unknown, context: string) => {
      const record = asObject(value, context)
      if (record['kind'] !== 'function') throw new Error(`${context}.kind must be 'function'`)
      return seal({
        id: asString(record['id'], `${context}.id`),
        name: asString(record['name'], `${context}.name`),
        kind: 'function',
        summary: asString(record['summary'], `${context}.summary`),
        signature: asString(record['signature'], `${context}.signature`),
        parameters: asArray(record['parameters'], `${context}.parameters`).map((item, i) =>
          ReferenceParameter.fromRaw(item, `${context}.parameters[${i}]`),
        ),
        returns: asString(record['returns'], `${context}.returns`),
        source: LineSourceLocation.fromRaw(record['source'], `${context}.source`),
      })
    },
  }))
  .build()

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
    fromRaw: (value: unknown, context: string, versionOverride: string | undefined) => {
      const record = asObject(value, context)
      if (record['schemaVersion'] !== 1) throw new Error(`${context}: unsupported schemaVersion`)
      return seal({
        schemaVersion: 1,
        package: PackageInfo.fromRaw(record['package'], `${context}.package`, versionOverride),
        symbols: asArray(record['symbols'], `${context}.symbols`).map((item, i) =>
          ReferenceSymbol.fromRaw(item, `${context}.symbols[${i}]`),
        ),
      })
    },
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
export const ApiRequestBody = Val.companion<ApiRequestBody>()
  .implAssoc(({ seal }) => ({
    fromRaw: (value: unknown, context: string) => {
      const record = asObject(value, context)
      return seal({
        required: asBoolean(record['required'], `${context}.required`),
        contentTypes: asArray(record['contentTypes'], `${context}.contentTypes`).map((item, i) =>
          asString(item, `${context}.contentTypes[${i}]`),
        ),
        schema: asString(record['schema'], `${context}.schema`),
      })
    },
  }))
  .build()

export type ApiResponse = Val<
  'ApiResponse',
  {
    status: string
    description: string
    schema: string | undefined
  }
>
export const ApiResponse = Val.companion<ApiResponse>()
  .implAssoc(({ seal }) => ({
    fromRaw: (value: unknown, context: string) => {
      const record = asObject(value, context)
      return seal({
        status: asString(record['status'], `${context}.status`),
        description: asString(record['description'], `${context}.description`),
        schema: asOptionalString(record['schema'], `${context}.schema`),
      })
    },
  }))
  .build()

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
export const ApiOperation = Val.companion<ApiOperation>()
  .implAssoc(({ seal }) => ({
    fromRaw: (value: unknown, context: string) => {
      const record = asObject(value, context)
      return seal({
        id: asString(record['id'], `${context}.id`),
        method: asString(record['method'], `${context}.method`),
        path: asString(record['path'], `${context}.path`),
        summary: asString(record['summary'], `${context}.summary`),
        tags: asArray(record['tags'], `${context}.tags`).map((item, i) =>
          asString(item, `${context}.tags[${i}]`),
        ),
        authentication: asArray(record['authentication'], `${context}.authentication`).map(
          (item, i) => asString(item, `${context}.authentication[${i}]`),
        ),
        requestBody:
          record['requestBody'] === undefined
            ? undefined
            : ApiRequestBody.fromRaw(record['requestBody'], `${context}.requestBody`),
        responses: asArray(record['responses'], `${context}.responses`).map((item, i) =>
          ApiResponse.fromRaw(item, `${context}.responses[${i}]`),
        ),
        source: SourceLocation.fromRaw(record['source'], `${context}.source`),
      })
    },
  }))
  .build()

export type ServerApiInfo = Val<
  'ServerApiInfo',
  { title: string; version: string; description: string }
>
export const ServerApiInfo = Val.companion<ServerApiInfo>()
  .implAssoc(({ seal }) => ({
    fromRaw: (value: unknown, context: string) => {
      const record = asObject(value, context)
      return seal({
        title: asString(record['title'], `${context}.title`),
        version: asString(record['version'], `${context}.version`),
        description: asString(record['description'], `${context}.description`),
      })
    },
  }))
  .build()

export type ServerReferenceModel = Val<
  'ServerReferenceModel',
  {
    schemaVersion: 1
    api: ServerApiInfo
    operations: ApiOperation[]
  }
>
export const ServerReferenceModel = Val.companion<ServerReferenceModel>()
  .implAssoc(({ seal }) => ({
    fromRaw: (value: unknown, context: string) => {
      const record = asObject(value, context)
      if (record['schemaVersion'] !== 1) throw new Error(`${context}: unsupported schemaVersion`)
      return seal({
        schemaVersion: 1,
        api: ServerApiInfo.fromRaw(record['api'], `${context}.api`),
        operations: asArray(record['operations'], `${context}.operations`).map((item, i) =>
          ApiOperation.fromRaw(item, `${context}.operations[${i}]`),
        ),
      })
    },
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
  .implAssoc(({ seal }) => ({
    fromRaw: (value: unknown, context: string) => {
      const record = asObject(value, context)
      const type = record['type']
      if (type !== 'string' && type !== 'boolean') {
        throw new Error(`${context}.type must be 'string' or 'boolean'`)
      }
      const group = record['group']
      if (group !== 'output' && group !== 'other') {
        throw new Error(`${context}.group must be 'output' or 'other'`)
      }
      const defaultValue = record['defaultValue']
      if (
        defaultValue !== undefined &&
        typeof defaultValue !== 'string' &&
        typeof defaultValue !== 'boolean'
      ) {
        throw new Error(`${context}.defaultValue must be string or boolean`)
      }
      return seal({
        name: asString(record['name'], `${context}.name`),
        short: asOptionalString(record['short'], `${context}.short`),
        type,
        valueName: asOptionalString(record['valueName'], `${context}.valueName`),
        description: asString(record['description'], `${context}.description`),
        defaultValue,
        choices: asOptionalStringArray(record['choices'], `${context}.choices`),
        group,
      })
    },
  }))
  .build()

export type CliCommandInput = Val<'CliCommandInput', { name: string; description: string[] }>
export const CliCommandInput = Val.companion<CliCommandInput>()
  .implAssoc(({ seal }) => ({
    fromRaw: (value: unknown, context: string) => {
      const record = asObject(value, context)
      return seal({
        name: asString(record['name'], `${context}.name`),
        description: asArray(record['description'], `${context}.description`).map((item, i) =>
          asString(item, `${context}.description[${i}]`),
        ),
      })
    },
  }))
  .build()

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
export const CliCommand = Val.companion<CliCommand>()
  .implAssoc(({ seal }) => ({
    fromRaw: (value: unknown, context: string) => {
      const record = asObject(value, context)
      return seal({
        name: asString(record['name'], `${context}.name`),
        summary: asString(record['summary'], `${context}.summary`),
        usage: asString(record['usage'], `${context}.usage`),
        input: CliCommandInput.fromRaw(record['input'], `${context}.input`),
        options: asArray(record['options'], `${context}.options`).map((item, i) =>
          CliOption.fromRaw(item, `${context}.options[${i}]`),
        ),
        examples: asArray(record['examples'], `${context}.examples`).map((item, i) =>
          asString(item, `${context}.examples[${i}]`),
        ),
      })
    },
  }))
  .build()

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
    fromRaw: (value: unknown, context: string, versionOverride: string | undefined) => {
      const record = asObject(value, context)
      if (record['schemaVersion'] !== 1) throw new Error(`${context}: unsupported schemaVersion`)
      return seal({
        schemaVersion: 1,
        package: PackageInfo.fromRaw(record['package'], `${context}.package`, versionOverride),
        commands: asArray(record['commands'], `${context}.commands`).map((item, i) =>
          CliCommand.fromRaw(item, `${context}.commands[${i}]`),
        ),
        source: SourceLocation.fromRaw(record['source'], `${context}.source`),
      })
    },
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
export const YamlReferenceField = Val.companion<YamlReferenceField>()
  .implAssoc(({ seal }) => ({
    fromRaw: (value: unknown, context: string) => {
      const record = asObject(value, context)
      return seal({
        name: asString(record['name'], `${context}.name`),
        type: asString(record['type'], `${context}.type`),
        description: asString(record['description'], `${context}.description`),
        required: asBoolean(record['required'], `${context}.required`),
        values: asOptionalStringArray(record['values'], `${context}.values`),
      })
    },
  }))
  .build()

export type YamlReferenceSection = Val<
  'YamlReferenceSection',
  {
    id: string
    title: string
    description: string
    fields: YamlReferenceField[]
  }
>
export const YamlReferenceSection = Val.companion<YamlReferenceSection>()
  .implAssoc(({ seal }) => ({
    fromRaw: (value: unknown, context: string) => {
      const record = asObject(value, context)
      return seal({
        id: asString(record['id'], `${context}.id`),
        title: asString(record['title'], `${context}.title`),
        description: asString(record['description'], `${context}.description`),
        fields: asArray(record['fields'], `${context}.fields`).map((item, i) =>
          YamlReferenceField.fromRaw(item, `${context}.fields[${i}]`),
        ),
      })
    },
  }))
  .build()

export type YamlReferenceExample = Val<'YamlReferenceExample', { file: string; contents: string }>
export const YamlReferenceExample = Val.companion<YamlReferenceExample>()
  .implAssoc(({ seal }) => ({
    fromRaw: (value: unknown, context: string) => {
      const record = asObject(value, context)
      return seal({
        file: asString(record['file'], `${context}.file`),
        contents: asString(record['contents'], `${context}.contents`),
      })
    },
  }))
  .build()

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
  .implAssoc(({ seal }) => ({
    fromRaw: (value: unknown, context: string) => {
      const record = asObject(value, context)
      if (record['schemaVersion'] !== 2) throw new Error(`${context}: unsupported schemaVersion`)
      return seal({
        schemaVersion: 2,
        title: asString(record['title'], `${context}.title`),
        description: asString(record['description'], `${context}.description`),
        sections: asArray(record['sections'], `${context}.sections`).map((item, i) =>
          YamlReferenceSection.fromRaw(item, `${context}.sections[${i}]`),
        ),
        example: YamlReferenceExample.fromRaw(record['example'], `${context}.example`),
        source: SourceLocation.fromRaw(record['source'], `${context}.source`),
      })
    },
  }))
  .build()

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
export const PluginField = Val.companion<PluginField>()
  .implAssoc(({ seal }) => ({
    fromRaw: (value: unknown, context: string) => {
      const record = asObject(value, context)
      return seal({
        name: asString(record['name'], `${context}.name`),
        type: asString(record['type'], `${context}.type`),
        title: asString(record['title'], `${context}.title`),
        required: asBoolean(record['required'], `${context}.required`),
        secret: asBoolean(record['secret'], `${context}.secret`),
        defaultValue: asOptionalString(record['defaultValue'], `${context}.defaultValue`),
        help: asOptionalString(record['help'], `${context}.help`),
        warning: asOptionalString(record['warning'], `${context}.warning`),
        choices: asOptionalStringArray(record['choices'], `${context}.choices`),
      })
    },
  }))
  .build()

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
export const PluginReference = Val.companion<PluginReference>()
  .implAssoc(({ seal }) => ({
    fromRaw: (value: unknown, context: string) => {
      const record = asObject(value, context)
      return seal({
        type: asString(record['type'], `${context}.type`),
        displayName: asString(record['displayName'], `${context}.displayName`),
        description: asString(record['description'], `${context}.description`),
        version: asOptionalString(record['version'], `${context}.version`),
        capabilities: asArray(record['capabilities'], `${context}.capabilities`).map((item, i) =>
          asString(item, `${context}.capabilities[${i}]`),
        ),
        webhook: asBoolean(record['webhook'], `${context}.webhook`),
        config: asArray(record['config'], `${context}.config`).map((item, i) =>
          PluginField.fromRaw(item, `${context}.config[${i}]`),
        ),
        options: asArray(record['options'], `${context}.options`).map((item, i) =>
          PluginField.fromRaw(item, `${context}.options[${i}]`),
        ),
        source: SourceLocation.fromRaw(record['source'], `${context}.source`),
      })
    },
  }))
  .build()

export type PluginsReferenceModel = Val<
  'PluginsReferenceModel',
  {
    schemaVersion: 1
    plugins: PluginReference[]
  }
>
export const PluginsReferenceModel = Val.companion<PluginsReferenceModel>()
  .implAssoc(({ seal }) => ({
    fromRaw: (value: unknown, context: string) => {
      const record = asObject(value, context)
      if (record['schemaVersion'] !== 1) throw new Error(`${context}: unsupported schemaVersion`)
      return seal({
        schemaVersion: 1,
        plugins: asArray(record['plugins'], `${context}.plugins`).map((item, i) =>
          PluginReference.fromRaw(item, `${context}.plugins[${i}]`),
        ),
      })
    },
  }))
  .build()

export type ServerDocsChannel = Val<'ServerDocsChannel', 'development' | 'beta' | 'stable'>
export const ServerDocsChannel = Val.companion<ServerDocsChannel>()
  .implAssoc(({ seal }) => ({
    fromRaw: (value: unknown, context: string) => {
      if (value !== 'development' && value !== 'beta' && value !== 'stable') {
        throw new Error(`${context} must be development, beta, or stable`)
      }
      return seal(value)
    },
  }))
  .build()

function asLocale(value: unknown, context: string): 'en' | 'ja' {
  if (value !== 'en' && value !== 'ja') throw new Error(`${context} must be en or ja`)
  return value
}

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
  .implAssoc(({ seal }) => ({
    fromRaw: (value: unknown, context: string) => {
      const record = asObject(value, context)
      return seal({
        id: asString(record['id'], `${context}.id`),
        title: asString(record['title'], `${context}.title`),
        description: asString(record['description'], `${context}.description`),
        locale: asLocale(record['locale'], `${context}.locale`),
        canonicalLocale: asLocale(record['canonicalLocale'], `${context}.canonicalLocale`),
        slug: asString(record['slug'], `${context}.slug`),
        status: asString(record['status'], `${context}.status`),
        audience: asString(record['audience'], `${context}.audience`),
        owner: asString(record['owner'], `${context}.owner`),
        related: asArray(record['related'], `${context}.related`).map((item, i) =>
          asString(item, `${context}.related[${i}]`),
        ),
        file: asString(record['file'], `${context}.file`),
        body: asString(record['body'], `${context}.body`),
      })
    },
  }))
  .build()

export type RepositoryDocumentOwner = Val<
  'RepositoryDocumentOwner',
  'project' | 'library' | 'cli' | 'server' | 'editor'
>
export const RepositoryDocumentOwner = Val.companion<RepositoryDocumentOwner>()
  .implAssoc(({ seal }) => ({
    fromRaw: (value: unknown, context: string) => {
      if (
        value !== 'project' &&
        value !== 'library' &&
        value !== 'cli' &&
        value !== 'server' &&
        value !== 'editor'
      ) {
        throw new Error(`${context} is invalid`)
      }
      return seal(value)
    },
  }))
  .build()

export type RepositoryDocumentKind = Val<
  'RepositoryDocumentKind',
  'overview' | 'guide' | 'reference' | 'policy'
>
export const RepositoryDocumentKind = Val.companion<RepositoryDocumentKind>()
  .implAssoc(({ seal }) => ({
    fromRaw: (value: unknown, context: string) => {
      if (
        value !== 'overview' &&
        value !== 'guide' &&
        value !== 'reference' &&
        value !== 'policy'
      ) {
        throw new Error(`${context} is invalid`)
      }
      return seal(value)
    },
  }))
  .build()

export type RepositoryDocumentAudience = Val<
  'RepositoryDocumentAudience',
  'user' | 'developer' | 'maintainer'
>
export const RepositoryDocumentAudience = Val.companion<RepositoryDocumentAudience>()
  .implAssoc(({ seal }) => ({
    fromRaw: (value: unknown, context: string) => {
      if (value !== 'user' && value !== 'developer' && value !== 'maintainer') {
        throw new Error(`${context} is invalid`)
      }
      return seal(value)
    },
  }))
  .build()

export type RepositoryDocumentPublication = Val<
  'RepositoryDocumentPublication',
  'public' | 'unlisted' | 'private'
>
export const RepositoryDocumentPublication = Val.companion<RepositoryDocumentPublication>()
  .implAssoc(({ seal }) => ({
    fromRaw: (value: unknown, context: string) => {
      if (value !== 'public' && value !== 'unlisted' && value !== 'private') {
        throw new Error(`${context} is invalid`)
      }
      return seal(value)
    },
  }))
  .build()

export type RepositoryDocumentSource = Val<
  'RepositoryDocumentSource',
  {
    locale: 'en' | 'ja'
    file: string
    body: string
  }
>
export const RepositoryDocumentSource = Val.companion<RepositoryDocumentSource>()
  .implAssoc(({ seal }) => ({
    fromRaw: (value: unknown, context: string) => {
      const record = asObject(value, context)
      return seal({
        locale: asLocale(record['locale'], `${context}.locale`),
        file: asString(record['file'], `${context}.file`),
        body: asString(record['body'], `${context}.body`),
      })
    },
  }))
  .build()

export type LocalizedText = Val<
  'LocalizedText',
  {
    en: string | undefined
    ja: string | undefined
  }
>
export const LocalizedText = Val.companion<LocalizedText>()
  .implAssoc(({ seal }) => ({
    fromRaw: (value: unknown, context: string) => {
      const record = asObject(value, context)
      return seal({
        en: asOptionalString(record['en'], `${context}.en`),
        ja: asOptionalString(record['ja'], `${context}.ja`),
      })
    },
  }))
  .build()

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
  .implAssoc(({ seal }) => ({
    fromRaw: (value: unknown, context: string) => {
      const record = asObject(value, context)
      return seal({
        en:
          record['en'] === undefined
            ? undefined
            : RepositoryDocumentSource.fromRaw(record['en'], `${context}.en`),
        ja:
          record['ja'] === undefined
            ? undefined
            : RepositoryDocumentSource.fromRaw(record['ja'], `${context}.ja`),
      })
    },
  }))
  .build()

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
  .implAssoc(({ seal }) => ({
    fromRaw: (value: unknown, context: string) => {
      const record = asObject(value, context)
      return seal({
        id: asString(record['id'], `${context}.id`),
        owner: RepositoryDocumentOwner.fromRaw(record['owner'], `${context}.owner`),
        route: asString(record['route'], `${context}.route`),
        kind: RepositoryDocumentKind.fromRaw(record['kind'], `${context}.kind`),
        audience: RepositoryDocumentAudience.fromRaw(record['audience'], `${context}.audience`),
        publication: RepositoryDocumentPublication.fromRaw(
          record['publication'],
          `${context}.publication`,
        ),
        searchable: asBoolean(record['searchable'], `${context}.searchable`),
        canonicalLocale: asLocale(record['canonicalLocale'], `${context}.canonicalLocale`),
        title: LocalizedText.fromRaw(record['title'], `${context}.title`),
        description: LocalizedText.fromRaw(record['description'], `${context}.description`),
        sources: LocalizedSources.fromRaw(record['sources'], `${context}.sources`),
      })
    },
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

export type ArtifactNavigationLink = Val<'ArtifactNavigationLink', { label: string; href: string }>
export const ArtifactNavigationLink = Val.companion<ArtifactNavigationLink>()
  .implAssoc(({ seal }) => ({
    fromRaw: (value: unknown, context: string) => {
      const record = asObject(value, context)
      return seal({
        label: asString(record['label'], `${context}.label`),
        href: asString(record['href'], `${context}.href`),
      })
    },
  }))
  .build()

export type ArtifactNavigationItem = Enum<
  'ArtifactNavigationItem',
  {
    Link: { href: string }
    Group: { links: ArtifactNavigationLink[] }
  },
  { label: string }
>
export const ArtifactNavigationItem = Enum.companion<ArtifactNavigationItem>()
  .implAssoc(() => ({
    fromRaw: (value: unknown, context: string): ArtifactNavigationItem => {
      const record = asObject(value, context)
      const label = asString(record['label'], `${context}.label`)
      if (record['href'] !== undefined) {
        return ArtifactNavigationItem.Link.create({
          label,
          href: asString(record['href'], `${context}.href`),
        })
      }
      return ArtifactNavigationItem.Group.create({
        label,
        links: asArray(record['links'], `${context}.links`).map((item, i) =>
          ArtifactNavigationLink.fromRaw(item, `${context}.links[${i}]`),
        ),
      })
    },
  }))
  .build()

export type ArtifactNavigation = Val<
  'ArtifactNavigation',
  {
    en: ArtifactNavigationItem[]
    ja: ArtifactNavigationItem[]
  }
>
export const ArtifactNavigation = Val.companion<ArtifactNavigation>()
  .implAssoc(({ seal }) => ({
    fromRaw: (value: unknown, context: string) => {
      const record = asObject(value, context)
      return seal({
        en: asArray(record['en'], `${context}.en`).map((item, i) =>
          ArtifactNavigationItem.fromRaw(item, `${context}.en[${i}]`),
        ),
        ja: asArray(record['ja'], `${context}.ja`).map((item, i) =>
          ArtifactNavigationItem.fromRaw(item, `${context}.ja[${i}]`),
        ),
      })
    },
  }))
  .build()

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
export const ServerDocsRelease = Val.companion<ServerDocsRelease>()
  .implAssoc(({ seal }) => ({
    fromRaw: (value: unknown, context: string) => {
      const record = asObject(value, context)
      const tag = record['tag']
      if (tag !== null && typeof tag !== 'string') {
        throw new Error(`${context}.tag must be string or null`)
      }
      return seal({
        version: asString(record['version'], `${context}.version`),
        productVersion: asString(record['productVersion'], `${context}.productVersion`),
        channel: ServerDocsChannel.fromRaw(record['channel'], `${context}.channel`),
        tag,
        sourceCommit: asString(record['sourceCommit'], `${context}.sourceCommit`),
      })
    },
  }))
  .build()

export type ServerDocsReferences = Val<
  'ServerDocsReferences',
  {
    api: ServerReferenceModel
    plugins: PluginsReferenceModel
  }
>
export const ServerDocsReferences = Val.companion<ServerDocsReferences>()
  .implAssoc(({ seal }) => ({
    fromRaw: (value: unknown, context: string) => {
      const record = asObject(value, context)
      return seal({
        api: ServerReferenceModel.fromRaw(record['api'], `${context}.api`),
        plugins: PluginsReferenceModel.fromRaw(record['plugins'], `${context}.plugins`),
      })
    },
  }))
  .build()

export type ArtifactIntegrityInputs = Val.Record<'ArtifactIntegrityInputs', string, string>
export const ArtifactIntegrityInputs = Val.Record.companion<ArtifactIntegrityInputs>()
  .implAssoc(({ fromEntries }) => ({
    fromRaw: (value: unknown, context: string) => {
      const record = asObject(value, context)
      const entries = Object.entries(record).map(
        ([key, entry]) => [key, asString(entry, `${context}.${key}`)] as const,
      )
      return fromEntries(entries)
    },
  }))
  .build()

export type ArtifactIntegrity = Val<
  'ArtifactIntegrity',
  {
    algorithm: 'sha256'
    inputs: ArtifactIntegrityInputs
    contentDigest: string
  }
>
export const ArtifactIntegrity = Val.companion<ArtifactIntegrity>()
  .implAssoc(({ seal }) => ({
    fromRaw: (value: unknown, context: string) => {
      const record = asObject(value, context)
      if (record['algorithm'] !== 'sha256') {
        throw new Error(`${context}.algorithm must be 'sha256'`)
      }
      return seal({
        algorithm: 'sha256',
        inputs: ArtifactIntegrityInputs.fromRaw(record['inputs'], `${context}.inputs`),
        contentDigest: asString(record['contentDigest'], `${context}.contentDigest`),
      })
    },
  }))
  .build()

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
  .implAssoc(({ seal }) => ({
    fromRaw: (value: unknown, context: string) => {
      const record = asObject(value, context)
      if (record['schemaVersion'] !== 2 || record['product'] !== 'server') {
        throw new Error(`${context}: unsupported ServerDocsArtifact schema`)
      }
      return seal({
        schemaVersion: 2,
        product: 'server',
        release: ServerDocsRelease.fromRaw(record['release'], `${context}.release`),
        references: ServerDocsReferences.fromRaw(record['references'], `${context}.references`),
        guides: asArray(record['guides'], `${context}.guides`).map((item, i) =>
          ServerGuideArtifact.fromRaw(item, `${context}.guides[${i}]`),
        ),
        pages: asArray(record['pages'], `${context}.pages`).map((item, i) =>
          RepositoryPage.fromRaw(item, `${context}.pages[${i}]`),
        ),
        navigation:
          record['navigation'] === undefined
            ? undefined
            : ArtifactNavigation.fromRaw(record['navigation'], `${context}.navigation`),
        integrity: ArtifactIntegrity.fromRaw(record['integrity'], `${context}.integrity`),
      })
    },
  }))
  .build()

export type ServerVersionAliases = Val<
  'ServerVersionAliases',
  {
    latest: string | undefined
    beta: string | undefined
    next: string | undefined
  }
>
export const ServerVersionAliases = Val.companion<ServerVersionAliases>()
  .implAssoc(({ seal }) => ({
    fromRaw: (value: unknown, context: string) => {
      const record = asObject(value, context)
      return seal({
        latest: asOptionalString(record['latest'], `${context}.latest`),
        beta: asOptionalString(record['beta'], `${context}.beta`),
        next: asOptionalString(record['next'], `${context}.next`),
      })
    },
  }))
  .build()

export type ServerVersionsModel = Val<
  'ServerVersionsModel',
  {
    schemaVersion: 1
    aliases: ServerVersionAliases
    versions: ServerDocsArtifact[]
  }
>
export const ServerVersionsModel = Val.companion<ServerVersionsModel>()
  .implAssoc(({ seal }) => ({
    fromRaw: (value: unknown, context: string) => {
      const record = asObject(value, context)
      if (record['schemaVersion'] !== 1) throw new Error(`${context}: unsupported schemaVersion`)
      return seal({
        schemaVersion: 1,
        aliases: ServerVersionAliases.fromRaw(record['aliases'], `${context}.aliases`),
        versions: asArray(record['versions'], `${context}.versions`).map((item, i) =>
          ServerDocsArtifact.fromRaw(item, `${context}.versions[${i}]`),
        ),
      })
    },
  }))
  .build()

// The committed references leave out package versions, which the release pull request bumps
// without regenerating them. The site reads the version from package.json at build time.
async function packageVersion(packageDirectory: string): Promise<string> {
  const manifestPath = path.resolve('../..', packageDirectory, 'package.json')
  const manifest: unknown = JSON.parse(await readFile(manifestPath, 'utf8'))
  const version =
    typeof manifest === 'object' && manifest !== null && !Array.isArray(manifest)
      ? (manifest as Record<string, unknown>)['version']
      : undefined
  if (typeof version !== 'string') throw new Error(`${manifestPath} has no version`)
  return version
}

export async function loadCoreReference(): Promise<PackageReferenceModel> {
  const modelPath = path.resolve('references/core.json')
  const raw: unknown = JSON.parse(await readFile(modelPath, 'utf8'))
  const version = await packageVersion('libs/@shumoku/renderer')
  return PackageReferenceModel.fromRaw(raw, modelPath, version)
}

export async function loadServerReference(): Promise<ServerReferenceModel> {
  const modelPath = path.resolve('references/server.json')
  const raw: unknown = JSON.parse(await readFile(modelPath, 'utf8'))
  return ServerReferenceModel.fromRaw(raw, modelPath)
}

export async function loadCliReference(): Promise<CliReferenceModel> {
  const modelPath = path.resolve('references/cli.json')
  const raw: unknown = JSON.parse(await readFile(modelPath, 'utf8'))
  const version = await packageVersion('apps/cli')
  return CliReferenceModel.fromRaw(raw, modelPath, version)
}

export async function loadYamlReference(): Promise<YamlReferenceModel> {
  const modelPath = path.resolve('references/yaml.json')
  const raw: unknown = JSON.parse(await readFile(modelPath, 'utf8'))
  return YamlReferenceModel.fromRaw(raw, modelPath)
}

export async function loadPluginsReference(): Promise<PluginsReferenceModel> {
  const modelPath = path.resolve('references/plugins.json')
  const raw: unknown = JSON.parse(await readFile(modelPath, 'utf8'))
  return PluginsReferenceModel.fromRaw(raw, modelPath)
}

export async function loadServerVersions(): Promise<ServerVersionsModel> {
  const modelPath = path.resolve('.generated/server-versions.json')
  const raw: unknown = JSON.parse(await readFile(modelPath, 'utf8'))
  return ServerVersionsModel.fromRaw(raw, modelPath)
}
