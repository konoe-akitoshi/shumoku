import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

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

interface ReferenceParameter {
  name: string
  type: string
  description: string
  optional: boolean
  defaultValue?: string
}

interface ReferenceSymbol {
  id: string
  name: string
  kind: 'function'
  summary: string
  signature: string
  parameters: ReferenceParameter[]
  returns: string
  source: {
    file: string
    line: number
    url: string
  }
}

interface PackageReferenceModel {
  schemaVersion: 1
  package: {
    name: string
    version: string
  }
  symbols: ReferenceSymbol[]
}

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url))
const docsRoot = path.resolve(scriptDirectory, '../..')
const repositoryRoot = path.resolve(docsRoot, '../..')
const outputDirectory = path.join(repositoryRoot, 'apps/docs/.generated')
const outputPath = path.join(outputDirectory, 'core.json')
const rendererRoot = path.join(repositoryRoot, 'libs/@shumoku/renderer')
const packagePath = path.join(rendererRoot, 'package.json')
const entryPath = path.join(rendererRoot, 'src/static.ts')
const coreEntryPath = path.join(repositoryRoot, 'libs/@shumoku/core/src/index.ts')
const typeFormat = TypeFormatFlags.NoTruncation

function hasFlag(flags: number, flag: number): boolean {
  return (flags & flag) !== 0
}

function isInternal(checker: Checker, symbol: TsSymbol): boolean {
  return checker.getJsDocTagsOfSymbol(symbol).some((tag) => tag.name === 'internal')
}

function describeFunction(
  checker: Checker,
  project: Project,
  name: string,
  symbol: TsSymbol,
): ReferenceSymbol {
  const signature = checker.getSignaturesOfType(
    checker.getTypeOfSymbol(symbol),
    SignatureKind.Call,
  )[0]
  const declaration = signature?.declaration?.resolve(project)
  if (!signature || !declaration || !isFunctionDeclaration(declaration)) {
    throw new Error(`${name} has no function declaration`)
  }
  const sourceFile = declaration.getSourceFile()

  const parameters = signature.getParameters().map((parameter, index): ReferenceParameter => {
    const node = declaration.parameters[index]
    if (!node) throw new Error(`${name} has no declaration for parameter ${parameter.name}`)
    // The written type, so an optional parameter is not widened with `undefined`.
    const type = node.type
      ? checker.getTypeFromTypeNode(node.type)
      : checker.getTypeOfSymbol(parameter)
    const defaultValue = node.initializer?.getText(sourceFile)
    return {
      name: parameter.name,
      type: checker.typeToString(type, undefined, typeFormat),
      description: checker.getDocumentationCommentOfSymbol(parameter).trim(),
      optional: node.questionToken !== undefined || defaultValue !== undefined,
      ...(defaultValue === undefined ? {} : { defaultValue }),
    }
  })
  const returns = checker.typeToString(signature.getReturnType(), undefined, typeFormat)
  const parameterList = parameters
    .map((parameter) => `${parameter.name}${parameter.optional ? '?' : ''}: ${parameter.type}`)
    .join(', ')

  const nameNode = declaration.name ?? declaration
  const line = sourceFile.getLineAndCharacterOfPosition(nameNode.getStart(sourceFile)).line + 1
  const file = path.relative(repositoryRoot, sourceFile.fileName).split(path.sep).join('/')

  return {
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
      url: `https://github.com/konoe-akitoshi/shumoku/blob/main/${file}#L${line}`,
    },
  }
}

function readSymbols(api: API): ReferenceSymbol[] {
  const config = api.parseConfigFile(path.join(rendererRoot, 'tsconfig.json'))
  // Core is read from its source, so a function the renderer re-exports from core is found there.
  const snapshot = api.createSnapshot({
    createPrograms: [
      {
        rootFiles: [entryPath],
        compilerOptions: {
          ...config.options,
          noEmit: true,
          paths: { '@shumoku/core': [coreEntryPath] },
        },
      },
    ],
  })
  const project = snapshot.getProjects()[0]
  if (!project) throw new Error('TypeScript created no program for the renderer')
  const { checker } = project
  const moduleSymbol = checker.getSymbolOfSourceFile(entryPath)
  if (!moduleSymbol) throw new Error(`TypeScript did not read ${entryPath}`)

  return checker
    .getExportsOfModule(moduleSymbol)
    .flatMap((exported) => {
      const symbol = hasFlag(exported.flags, SymbolFlags.Alias)
        ? checker.getAliasedSymbol(exported)
        : exported
      if (!hasFlag(symbol.flags, SymbolFlags.Function) || isInternal(checker, symbol)) return []
      return [describeFunction(checker, project, exported.name, symbol)]
    })
    .sort((left, right) => left.name.localeCompare(right.name))
}

const packageJson: unknown = JSON.parse(await readFile(packagePath, 'utf8'))
const packageRecord =
  typeof packageJson === 'object' && packageJson !== null
    ? (packageJson as Record<string, unknown>)
    : {}
const packageName = packageRecord['name']
const packageVersion = packageRecord['version']
const api = new API({ cwd: repositoryRoot })
const symbols = (() => {
  try {
    return readSymbols(api)
  } finally {
    api.close()
  }
})()

if (symbols.length === 0) throw new Error('TypeScript found no public renderer functions')

const model: PackageReferenceModel = {
  schemaVersion: 1,
  package: {
    name: `${typeof packageName === 'string' ? packageName : '@shumoku/renderer'}/static`,
    version: typeof packageVersion === 'string' ? packageVersion : '0.0.0',
  },
  symbols,
}

await mkdir(outputDirectory, { recursive: true })
await writeFile(outputPath, `${JSON.stringify(model, null, 2)}\n`)
console.log(
  `[docs] generated ${path.relative(repositoryRoot, outputPath)} (${symbols.length} symbols)`,
)
