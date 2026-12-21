import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { Result } from '@praha/byethrow'
import { ErrorFactory } from '@praha/error-factory'
import { flow } from '@shumoku/utils'
import { PackageInfo } from '#lib/domain/reference.js'
import { ServerVersionsModel } from '#lib/domain/server-docs.js'
import type { SchemaParseError } from '#lib/shared/valibot.js'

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

export type ModelLoadError = ModelReadError | ModelJsonError | SchemaParseError

export function loadServerVersions(): Result.ResultAsync<ServerVersionsModel, ModelLoadError> {
  const modelPath = path.resolve('.generated/server-versions.json')

  return flow(
    readJsonFile(modelPath),
    Result.andThen((raw) => ServerVersionsModel.fromRaw(raw, modelPath)),
  )
}

/** The name and version in a workspace package's `package.json`. */
export function loadPackageInfo(
  repoRoot: string,
  packageDirectory: string,
): Result.ResultAsync<PackageInfo, ModelLoadError> {
  const manifestPath = path.join(repoRoot, packageDirectory, 'package.json')

  return flow(
    readJsonFile(manifestPath),
    Result.andThen((raw) => PackageInfo.fromRaw(raw, manifestPath)),
  )
}

export async function readJsonFile(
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
