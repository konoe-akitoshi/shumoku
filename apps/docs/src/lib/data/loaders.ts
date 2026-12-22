import path from 'node:path'
import { Result } from '@praha/byethrow'
import { flow } from '@shumoku/utils'
import { type ModelLoadError, readJsonFile } from '#lib/data/files.ts'
import { PackageInfo } from '#lib/domain/reference.ts'
import { ServerVersionsModel } from '#lib/domain/server-docs.ts'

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
