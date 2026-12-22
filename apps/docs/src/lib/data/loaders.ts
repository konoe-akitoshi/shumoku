import path from 'node:path'
import { flow } from '@shumoku/utils'
import { readJsonFile } from '#lib/data/files.ts'
import { PackageInfo } from '#lib/domain/reference.ts'
import { ServerVersionsModel } from '#lib/domain/server-docs.ts'

export function loadServerVersions(): Promise<ServerVersionsModel> {
  const modelPath = path.resolve('.generated/server-versions.json')

  return flow(readJsonFile(modelPath), (raw) => ServerVersionsModel.fromRaw(raw, modelPath))
}

/** The name and version in a workspace package's `package.json`. */
export function loadPackageInfo(repoRoot: string, packageDirectory: string): Promise<PackageInfo> {
  const manifestPath = path.join(repoRoot, packageDirectory, 'package.json')

  return flow(readJsonFile(manifestPath), (raw) => PackageInfo.fromRaw(raw, manifestPath))
}
