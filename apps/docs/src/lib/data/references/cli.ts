import { Result } from '@praha/byethrow'
import { flow } from '@shumoku/utils'
import type { ModelLoadError } from '#lib/data/files.ts'
import { loadPackageInfo } from '#lib/data/loaders.ts'
import { CliReferenceModel } from '#lib/domain/reference.ts'
import { repositoryFileUrl } from '#lib/domain/site.ts'
import { renderCommand } from '../../../../../cli/src/command.js'

const COMMAND_FILE = 'apps/cli/src/command.ts'

/** Describes the CLI from the command definitions its argument parser and `--help` use. */
export function loadCliReference(
  repoRoot: string,
): Result.ResultAsync<CliReferenceModel, ModelLoadError> {
  return flow(
    loadPackageInfo(repoRoot, 'apps/cli'),
    Result.andThen((info) =>
      CliReferenceModel.seal({
        package: info,
        commands: [renderCommand],
        source: {
          file: COMMAND_FILE,
          url: repositoryFileUrl('main', COMMAND_FILE),
        },
      }),
    ),
  )
}
