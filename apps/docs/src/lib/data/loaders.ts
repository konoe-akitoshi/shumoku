import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { Result } from '@praha/byethrow'
import { ErrorFactory } from '@praha/error-factory'
import { flow } from '@shumoku/utils'
import * as v from 'valibot'
import {
  CliReferenceModel,
  type ModelParseError,
  PackageReferenceModel,
  parseModel,
  PluginsReferenceModel,
  ServerReferenceModel,
  ServerVersionsModel,
  YamlReferenceModel,
} from '#lib/domain/model.js'

const PACKAGE_MANIFEST_SCHEMA = v.object({ version: v.string() })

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

export type ModelLoadError = ModelReadError | ModelJsonError | ModelParseError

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

// The committed references leave out package versions, which the release pull request bumps
// without regenerating them. The site reads the version from package.json at build time.
function packageVersion(packageDirectory: string): Result.ResultAsync<string, ModelLoadError> {
  const manifestPath = path.resolve('../..', packageDirectory, 'package.json')

  return flow(
    readJsonFile(manifestPath),
    Result.andThen((manifest) => parseModel(PACKAGE_MANIFEST_SCHEMA, manifest, manifestPath)),
    Result.map(({ version }) => version),
  )
}
