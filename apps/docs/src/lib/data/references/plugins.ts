import { readdir } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import * as v from 'valibot'
import { Val } from 'valof'
import { loadPackageInfo } from '#lib/data/loaders.ts'
import { PluginReference, PluginsReferenceModel } from '#lib/domain/reference.ts'
import { repositoryFileUrl } from '#lib/domain/site.ts'
import { optionalField, parse } from '#lib/shared/valibot.ts'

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

const ConfigPropertySchema: v.GenericSchema<unknown, ConfigProperty> = v.pipe(
  v.object({
    type: v.optional(v.string(), 'unknown'),
    title: optionalField(v.string()),
    help: optionalField(v.string()),
    warning: optionalField(v.string()),
    format: optionalField(v.string()),
    secret: v.optional(v.boolean(), false),
    default: v.optional(v.unknown()),
    oneOf: v.optional(
      v.array(v.object({ const: v.optional(v.unknown()), title: optionalField(v.string()) })),
      () => [],
    ),
    enum: v.optional(v.array(v.unknown()), () => []),
    required: v.optional(v.array(v.string()), () => []),
    properties: v.optional(
      v.record(
        v.string(),
        v.lazy(() => ConfigPropertySchema),
      ),
      () => ({}),
    ),
  }),
  v.transform((property) =>
    ConfigProperty.seal({
      type: property.type,
      title: property.title,
      help: property.help,
      warning: property.warning,
      secret: property.secret || property.format === 'password',
      defaultValue: renderValue(property.default),
      choices: [
        ...property.oneOf.map(({ const: value, title }) =>
          title ? `${renderValue(value) ?? ''} — ${title}` : (renderValue(value) ?? ''),
        ),
        ...property.enum.map((value) => renderValue(value) ?? ''),
      ].filter((choice) => choice !== ''),
      nested:
        property.type === 'object'
          ? describeProperties(property.properties, property.required)
          : [],
    }),
  ),
)

const ConfigSchema = v.object({
  properties: v.record(v.string(), ConfigPropertySchema),
  required: v.optional(v.array(v.string()), () => []),
})

const DescriptorSchema = v.object({
  type: v.pipe(v.string(), v.nonEmpty()),
  displayName: v.pipe(v.string(), v.nonEmpty()),
  description: v.optional(v.string(), ''),
  version: v.optional(v.string()),
  capabilities: v.array(v.string()),
  webhook: v.optional(v.boolean(), false),
  configSchema: v.optional(ConfigSchema),
  optionsSchema: v.optional(ConfigSchema),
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
  schema: v.InferOutput<typeof ConfigSchema> | undefined,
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
