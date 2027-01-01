import { readdir } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { scope, type } from 'arktype'
import { Val } from 'valof'
import { loadPackageInfo } from '#lib/data/loaders.ts'
import { PluginReference, PluginsReferenceModel } from '#lib/domain/reference.ts'
import { repositoryFileUrl } from '#lib/domain/site.ts'
import { parse } from '#lib/shared/schema.ts'

const PLUGINS_DIRECTORY = 'libs/plugins'
const MANUAL_PLUGIN_FILE = 'apps/server/api/src/plugins/manual-plugin.ts'

type ConfigProperty = Val<
  'ConfigProperty',
  {
    type: string
    title: string | undefined
    help: string | undefined
    warning: string | undefined
    secret: boolean
    defaultValue: string | undefined
    choices: string[]
    /** The fields of an object's own properties, named relative to it. */
    nested: PluginReference['config'][number][]
  }
>
const ConfigProperty = Val.companion<ConfigProperty>().build()

const { configProperty: ConfigPropertySchema } = scope({
  oneOfItem: {
    'const?': 'unknown',
    'title?': 'string | undefined',
  },
  configProperty: [
    {
      'type?': 'string',
      'title?': 'string | undefined',
      'help?': 'string | undefined',
      'warning?': 'string | undefined',
      'format?': 'string | undefined',
      'secret?': 'boolean',
      'default?': 'unknown',
      'oneOf?': 'oneOfItem[]',
      'enum?': 'unknown[]',
      'required?': 'string[]',
      'properties?': { '[string]': 'configProperty' },
    },
    '=>',
    (property): ConfigProperty => {
      const propertyType = property.type ?? 'unknown'

      return ConfigProperty.seal({
        type: propertyType,
        title: property.title,
        help: property.help,
        warning: property.warning,
        secret: (property.secret ?? false) || property.format === 'password',
        defaultValue: renderValue(property.default),
        choices: [
          ...(property.oneOf ?? []).map(({ const: value, title }) =>
            title ? `${renderValue(value) ?? ''} — ${title}` : (renderValue(value) ?? ''),
          ),
          ...(property.enum ?? []).map((value) => renderValue(value) ?? ''),
        ].filter((choice) => choice !== ''),
        nested:
          propertyType === 'object'
            ? describeProperties(property.properties ?? {}, property.required ?? [])
            : [],
      })
    },
  ],
}).export()

const ConfigSchema = type({
  properties: { '[string]': ConfigPropertySchema },
  required: type('string[]').default(() => []),
})

const DescriptorSchema = type({
  type: 'string > 0',
  displayName: 'string > 0',
  description: 'string = ""',
  'version?': 'string',
  capabilities: 'string[]',
  webhook: 'boolean = false',
  'configSchema?': ConfigSchema,
  'optionsSchema?': ConfigSchema,
})

/**
 * Describes the plugins the Server bundles, from the descriptors they register. It imports their
 * TypeScript by path, so it runs from the scripts (tsx) and not from the bundled site.
 */
export async function loadPluginsReference(repoRoot: string): Promise<PluginsReferenceModel> {
  const directories = await pluginDirectories(repoRoot)
  const plugins = await Promise.all([
    ...directories.map((directory) =>
      describePlugin(repoRoot, `${directory}/src/index.ts`, directory),
    ),
    describePlugin(repoRoot, MANUAL_PLUGIN_FILE, undefined),
  ])

  return PluginsReferenceModel.seal({
    schemaVersion: 1,
    plugins: plugins.sort((left, right) => left.displayName.localeCompare(right.displayName)),
  })
}

async function pluginDirectories(repoRoot: string): Promise<string[]> {
  const entries = await readdir(path.join(repoRoot, PLUGINS_DIRECTORY), { withFileTypes: true })

  return entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => `${PLUGINS_DIRECTORY}/${entry.name}`)
    .sort()
}

async function describePlugin(
  repoRoot: string,
  file: string,
  packageDirectory: string | undefined,
): Promise<PluginReference> {
  const descriptor = parse(DescriptorSchema, await readDescriptor(repoRoot, file), file)
  const info = packageDirectory ? await loadPackageInfo(repoRoot, packageDirectory) : undefined

  return PluginReference.seal({
    type: descriptor.type,
    displayName: descriptor.displayName,
    description: descriptor.description,
    version: descriptor.version ?? info?.version,
    capabilities: descriptor.capabilities,
    webhook: descriptor.webhook,
    config: describeSchema(descriptor.configSchema),
    options: describeSchema(descriptor.optionsSchema),
    source: {
      file,
      url: repositoryFileUrl('main', file),
    },
  })
}

/** The descriptor the module passes to the registry. */
async function readDescriptor(repoRoot: string, file: string): Promise<unknown> {
  const module: Record<string, unknown> = await import(
    pathToFileURL(path.join(repoRoot, file)).href
  )
  const register = module['register'] ?? module['registerManualPlugin']
  if (typeof register !== 'function') throw new Error(`${file}: no plugin register function`)

  let descriptor: unknown
  register({
    registerDescriptor(value: unknown) {
      descriptor = value
    },
    register(type: string, displayName: string, capabilities: string[]) {
      descriptor = { type, displayName, capabilities }
    },
  })

  return descriptor
}

function describeSchema(
  schema: typeof ConfigSchema.infer | undefined,
): PluginReference['config'][number][] {
  return schema ? describeProperties(schema.properties, schema.required) : []
}

/** One field per property, each object followed by its own properties under a dotted name. */
function describeProperties(
  properties: Readonly<Record<string, ConfigProperty>>,
  required: readonly string[],
): PluginReference['config'][number][] {
  return Object.entries(properties).flatMap(([name, property]) => [
    {
      name,
      type: property.type === 'array' ? 'string[]' : property.type,
      title: property.title ?? name,
      required: required.includes(name),
      secret: property.secret,
      defaultValue: property.defaultValue,
      help: property.help || undefined,
      warning: property.warning || undefined,
      choices: property.choices.length > 0 ? property.choices : undefined,
    },
    ...property.nested.map((field) => ({ ...field, name: `${name}.${field.name}` })),
  ])
}

function renderValue(value: unknown): string | undefined {
  if (value === undefined || typeof value === 'string') return value

  return JSON.stringify(value)
}
