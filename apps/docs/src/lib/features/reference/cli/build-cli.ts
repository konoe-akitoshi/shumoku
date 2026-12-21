import { Result } from '@praha/byethrow'
import { flow } from '@shumoku/utils'
import { loadPackageInfo, type ModelLoadError } from '#lib/data/loaders.js'
import {
  CliCommand,
  CliCommandInput,
  CliOption,
  CliReferenceModel,
  SourceLocation,
} from '#lib/domain/model.js'
import {
  type CliCommand as CliCommandDefinition,
  renderCommand,
} from '../../../../../../cli/src/command.js'

const COMMAND_FILE = 'apps/cli/src/command.ts'

/** Describes the CLI from the command definitions its argument parser and `--help` use. */
export function buildCliReference(
  repoRoot: string,
): Result.ResultAsync<CliReferenceModel, ModelLoadError> {
  return flow(
    loadPackageInfo(repoRoot, 'apps/cli'),
    Result.map((info) =>
      CliReferenceModel.seal({
        package: info,
        commands: [describeCommand(renderCommand)],
        source: SourceLocation.seal({
          file: COMMAND_FILE,
          url: `https://github.com/konoe-akitoshi/shumoku/blob/main/${COMMAND_FILE}`,
        }),
      }),
    ),
  )
}

function describeCommand(command: CliCommandDefinition): CliCommand {
  return CliCommand.seal({
    ...command,
    input: CliCommandInput.seal(command.input),
    options: command.options.map((option) =>
      CliOption.seal({
        name: option.name,
        short: option.short,
        type: option.type,
        valueName: option.valueName,
        description: option.description,
        defaultValue: option.defaultValue,
        choices: option.choices,
        group: option.group,
      }),
    ),
  })
}
