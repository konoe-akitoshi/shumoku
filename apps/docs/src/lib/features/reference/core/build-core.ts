import path from 'node:path'
import { Result } from '@praha/byethrow'
import { ErrorFactory } from '@praha/error-factory'
import { isFunctionDeclaration } from 'typescript7/ast/is'
import {
  API,
  type Checker,
  type Project,
  SignatureKind,
  type Symbol as TsSymbol,
  SymbolFlags,
  TypeFormatFlags,
} from 'typescript7/sync'
import { loadPackageInfo, type ModelLoadError } from '#lib/data/loaders.js'
import {
  LineSourceLocation,
  PackageInfo,
  PackageReferenceModel,
  ReferenceParameter,
  ReferenceSymbol,
} from '#lib/domain/model.js'

const RENDERER_DIRECTORY = 'libs/@shumoku/renderer'
const ENTRY_FILE = `${RENDERER_DIRECTORY}/src/static.ts`
const CORE_ENTRY_FILE = 'libs/@shumoku/core/src/index.ts'

export class CoreReferenceError extends ErrorFactory({
  name: 'CoreReferenceError',
  message: ({ details }) => `${ENTRY_FILE}: ${details}`,
  fields: ErrorFactory.fields<{ details: string }>(),
}) {}

/** Describes every public function `@shumoku/renderer/static` exports, from its types and TSDoc. */
export async function buildCoreReference(
  repoRoot: string,
): Result.ResultAsync<PackageReferenceModel, CoreReferenceError | ModelLoadError> {
  const info = await loadPackageInfo(repoRoot, RENDERER_DIRECTORY)
  if (Result.isFailure(info)) return info

  const symbols = readSymbols(repoRoot)
  if (Result.isFailure(symbols)) return symbols
  if (symbols.value.length === 0) {
    return Result.fail(new CoreReferenceError({ details: 'no public functions found' }))
  }

  return Result.succeed(
    PackageReferenceModel.seal({
      package: PackageInfo.seal({
        name: `${info.value.name}/static`,
        version: info.value.version,
      }),
      symbols: symbols.value,
    }),
  )
}

function readSymbols(repoRoot: string): Result.Result<ReferenceSymbol[], CoreReferenceError> {
  const api = new API({ cwd: repoRoot })
  try {
    return readExportedFunctions(api, repoRoot)
  } finally {
    api.close()
  }
}

function readExportedFunctions(
  api: API,
  repoRoot: string,
): Result.Result<ReferenceSymbol[], CoreReferenceError> {
  const entryPath = path.join(repoRoot, ENTRY_FILE)
  const config = api.parseConfigFile(path.join(repoRoot, RENDERER_DIRECTORY, 'tsconfig.json'))
  // Core is read from its source, so a function the renderer re-exports from core is found there.
  const snapshot = api.createSnapshot({
    createPrograms: [
      {
        rootFiles: [entryPath],
        compilerOptions: {
          ...config.options,
          noEmit: true,
          paths: { '@shumoku/core': [path.join(repoRoot, CORE_ENTRY_FILE)] },
        },
      },
    ],
  })
  const project = snapshot.getProjects()[0]
  if (!project) {
    return Result.fail(new CoreReferenceError({ details: 'TypeScript created no program' }))
  }

  const { checker } = project
  const moduleSymbol = checker.getSymbolOfSourceFile(entryPath)
  if (!moduleSymbol) {
    return Result.fail(new CoreReferenceError({ details: 'TypeScript did not read the file' }))
  }

  return Result.sequence(
    checker
      .getExportsOfModule(moduleSymbol)
      .map((exported) => ({
        name: exported.name,
        symbol: hasFlag(exported.flags, SymbolFlags.Alias)
          ? checker.getAliasedSymbol(exported)
          : exported,
      }))
      .filter(
        ({ symbol }) => hasFlag(symbol.flags, SymbolFlags.Function) && !isInternal(checker, symbol),
      )
      .sort((left, right) => left.name.localeCompare(right.name))
      .map(({ name, symbol }) => describeFunction(project, repoRoot, name, symbol)),
  )
}

function describeFunction(
  project: Project,
  repoRoot: string,
  name: string,
  symbol: TsSymbol,
): Result.Result<ReferenceSymbol, CoreReferenceError> {
  const { checker } = project
  const signature = checker.getSignaturesOfType(
    checker.getTypeOfSymbol(symbol),
    SignatureKind.Call,
  )[0]
  const declaration = signature?.declaration?.resolve(project)
  if (!signature || !declaration || !isFunctionDeclaration(declaration)) {
    return Result.fail(new CoreReferenceError({ details: `${name} has no function declaration` }))
  }

  const sourceFile = declaration.getSourceFile()
  const parameterResults = signature.getParameters().map((parameter, index) => {
    const node = declaration.parameters[index]
    if (!node) {
      return Result.fail(
        new CoreReferenceError({
          details: `${name} has no declaration for parameter ${parameter.name}`,
        }),
      )
    }

    // The written type, so an optional parameter is not widened with `undefined`.
    const type = node.type
      ? checker.getTypeFromTypeNode(node.type)
      : checker.getTypeOfSymbol(parameter)
    const defaultValue = node.initializer?.getText(sourceFile)

    return Result.succeed(
      ReferenceParameter.seal({
        name: parameter.name,
        type: checker.typeToString(type, undefined, TypeFormatFlags.NoTruncation),
        description: checker.getDocumentationCommentOfSymbol(parameter).trim(),
        optional: node.questionToken !== undefined || defaultValue !== undefined,
        defaultValue,
      }),
    )
  })
  const parameters = Result.sequence(parameterResults)
  if (Result.isFailure(parameters)) return parameters

  const returns = checker.typeToString(
    signature.getReturnType(),
    undefined,
    TypeFormatFlags.NoTruncation,
  )
  const parameterList = parameters.value
    .map((parameter) => `${parameter.name}${parameter.optional ? '?' : ''}: ${parameter.type}`)
    .join(', ')

  const nameNode = declaration.name ?? declaration
  const line = sourceFile.getLineAndCharacterOfPosition(nameNode.getStart(sourceFile)).line + 1
  const file = path.relative(repoRoot, sourceFile.fileName).split(path.sep).join('/')

  return Result.succeed(
    ReferenceSymbol.seal({
      id: `@shumoku/renderer/static.${name}`,
      name,
      kind: 'function',
      summary: checker.getDocumentationCommentOfSymbol(symbol).trim(),
      signature: `${name}(${parameterList}): ${returns}`,
      parameters: parameters.value,
      returns,
      source: LineSourceLocation.seal({
        file,
        line,
        url: `https://github.com/konoe-akitoshi/shumoku/blob/main/${file}#L${line}`,
      }),
    }),
  )
}

function hasFlag(flags: number, flag: number): boolean {
  return (flags & flag) !== 0
}

function isInternal(checker: Checker, symbol: TsSymbol): boolean {
  return checker.getJsDocTagsOfSymbol(symbol).some((tag) => tag.name === 'internal')
}
