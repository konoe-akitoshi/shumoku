import path from 'node:path'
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
import { loadPackageInfo } from '#lib/data/loaders.ts'
import { PackageInfo, PackageReferenceModel, ReferenceSymbol } from '#lib/domain/reference.ts'
import { repositoryFileUrl } from '#lib/domain/site.ts'

const RENDERER_DIRECTORY = 'libs/@shumoku/renderer'
const ENTRY_FILE = `${RENDERER_DIRECTORY}/src/static.ts`
const CORE_ENTRY_FILE = 'libs/@shumoku/core/src/index.ts'

/** Describes every public function `@shumoku/renderer/static` exports, from its types and TSDoc. */
export async function loadCoreReference(repoRoot: string): Promise<PackageReferenceModel> {
  const { name, version } = await loadPackageInfo(repoRoot, RENDERER_DIRECTORY)
  const symbols = readSymbols(repoRoot)
  if (symbols.length === 0) throw new Error(`${ENTRY_FILE}: no public functions found`)

  return PackageReferenceModel.seal({
    package: PackageInfo.seal({ name: `${name}/static`, version }),
    symbols,
  })
}

function readSymbols(repoRoot: string): ReferenceSymbol[] {
  const api = new API({ cwd: repoRoot })
  try {
    return readExportedFunctions(api, repoRoot)
  } finally {
    api.close()
  }
}

function readExportedFunctions(api: API, repoRoot: string): ReferenceSymbol[] {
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
  if (!project) throw new Error(`${ENTRY_FILE}: TypeScript created no program`)

  const { checker } = project
  const moduleSymbol = checker.getSymbolOfSourceFile(entryPath)
  if (!moduleSymbol) throw new Error(`${ENTRY_FILE}: TypeScript did not read the file`)

  return checker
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
    .map(({ name, symbol }) => describeFunction(project, repoRoot, name, symbol))
}

function describeFunction(
  project: Project,
  repoRoot: string,
  name: string,
  symbol: TsSymbol,
): ReferenceSymbol {
  const { checker } = project
  const signature = checker.getSignaturesOfType(
    checker.getTypeOfSymbol(symbol),
    SignatureKind.Call,
  )[0]
  const declaration = signature?.declaration?.resolve(project)
  if (!signature || !declaration || !isFunctionDeclaration(declaration)) {
    throw new Error(`${ENTRY_FILE}: ${name} has no function declaration`)
  }

  const sourceFile = declaration.getSourceFile()
  const parameters = signature.getParameters().map((parameter, index) => {
    const node = declaration.parameters[index]
    if (!node) {
      throw new Error(`${ENTRY_FILE}: ${name} has no declaration for parameter ${parameter.name}`)
    }

    // The written type, so an optional parameter is not widened with `undefined`.
    const type = node.type
      ? checker.getTypeFromTypeNode(node.type)
      : checker.getTypeOfSymbol(parameter)
    const defaultValue = node.initializer?.getText(sourceFile)

    return {
      name: parameter.name,
      type: checker.typeToString(type, undefined, TypeFormatFlags.NoTruncation),
      description: checker.getDocumentationCommentOfSymbol(parameter).trim(),
      optional: node.questionToken !== undefined || defaultValue !== undefined,
      defaultValue,
    }
  })

  const returns = checker.typeToString(
    signature.getReturnType(),
    undefined,
    TypeFormatFlags.NoTruncation,
  )
  const parameterList = parameters
    .map((parameter) => `${parameter.name}${parameter.optional ? '?' : ''}: ${parameter.type}`)
    .join(', ')

  const nameNode = declaration.name ?? declaration
  const line = sourceFile.getLineAndCharacterOfPosition(nameNode.getStart(sourceFile)).line + 1
  const file = path.relative(repoRoot, sourceFile.fileName).split(path.sep).join('/')

  return ReferenceSymbol.seal({
    id: `@shumoku/renderer/static.${name}`,
    name,
    kind: 'function',
    summary: checker.getDocumentationCommentOfSymbol(symbol).trim(),
    signature: `${name}(${parameterList}): ${returns}`,
    parameters,
    returns,
    source: {
      file,
      line,
      url: `${repositoryFileUrl('main', file)}#L${line}`,
    },
  })
}

function hasFlag(flags: number, flag: number): boolean {
  return (flags & flag) !== 0
}

function isInternal(checker: Checker, symbol: TsSymbol): boolean {
  return checker.getJsDocTagsOfSymbol(symbol).some((tag) => tag.name === 'internal')
}
