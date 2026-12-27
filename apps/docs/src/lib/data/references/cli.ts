import { loadPackageInfo } from '#lib/data/loaders.ts'
import { CliReferenceModel } from '#lib/domain/reference.ts'
import { repositoryFileUrl } from '#lib/domain/site.ts'
import { renderCommand } from '../../../../../cli/src/command.js'

const COMMAND_FILE = 'apps/cli/src/command.ts'

/** Describes the CLI from the command definitions its argument parser and `--help` use. */
export async function loadCliReference(repoRoot: string): Promise<CliReferenceModel> {
  return CliReferenceModel.fromRaw({
    package: await loadPackageInfo(repoRoot, 'apps/cli'),
    commands: [renderCommand],
    source: {
      file: COMMAND_FILE,
      url: repositoryFileUrl('main', COMMAND_FILE),
    },
  })
}
