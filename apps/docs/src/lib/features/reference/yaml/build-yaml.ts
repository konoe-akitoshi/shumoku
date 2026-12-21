import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { Result } from '@praha/byethrow'
import { ErrorFactory } from '@praha/error-factory'
import ts from 'typescript'
import { ModelReadError } from '#lib/data/loaders.js'
import {
  SourceLocation,
  YamlReferenceExample,
  YamlReferenceField,
  YamlReferenceModel,
  YamlReferenceSection,
} from '#lib/domain/model.js'

const EXAMPLE_FILE = 'libs/@shumoku/core/examples/getting-started.yaml'
const SCHEMA_FILE = 'libs/@shumoku/core/src/input/model.ts'

/** Sections in reading order: the document, then what it lists, then the smaller shapes. */
const SECTIONS = [
  { id: 'document', title: 'Document', type: 'Network' },
  { id: 'node', title: 'Node', type: 'Node' },
  { id: 'port', title: 'Port', type: 'Port' },
  { id: 'link', title: 'Link', type: 'Link' },
  { id: 'node-end', title: 'Link end: node', type: 'NodeEnd' },
  { id: 'segment-end', title: 'Link end: segment', type: 'SegmentEnd' },
  { id: 'routing-domain-end', title: 'Link end: routing domain', type: 'RoutingDomainEnd' },
  { id: 'plug', title: 'Plug', type: 'Plug' },
  { id: 'module', title: 'Module', type: 'Module' },
  { id: 'cable', title: 'Cable', type: 'Cable' },
  { id: 'termination', title: 'Termination', type: 'Termination' },
  { id: 'group', title: 'Group', type: 'Group' },
  { id: 'segment', title: 'Segment', type: 'Segment' },
  { id: 'routing-domain', title: 'Routing domain', type: 'RoutingDomain' },
  { id: 'connection', title: 'Connection', type: 'Connection' },
  { id: 'redundancy', title: 'Redundancy set', type: 'Redundancy' },
] as const

/** Value shapes that fields refer to by name. */
const VALUE_TYPES = ['Rate', 'Length', 'Product', 'OneOrMore'] as const

export class YamlReferenceError extends ErrorFactory({
  name: 'YamlReferenceError',
  message: ({ details }) => `${SCHEMA_FILE}: ${details}`,
  fields: ErrorFactory.fields<{ details: string }>(),
}) {}

/** The input model's source file with the checker that resolves its TSDoc. */
class InputTypes {
  readonly #checker: ts.TypeChecker
  readonly #source: ts.SourceFile
  readonly #declarations: ReadonlyMap<string, ts.InterfaceDeclaration | ts.TypeAliasDeclaration>

  constructor(checker: ts.TypeChecker, source: ts.SourceFile) {
    this.#checker = checker
    this.#source = source
    this.#declarations = new Map(
      source.statements
        .filter(
          (statement) =>
            ts.isInterfaceDeclaration(statement) || ts.isTypeAliasDeclaration(statement),
        )
        .map((declaration) => [declaration.name.text, declaration]),
    )
  }

  /** The comment that opens the file. */
  description(): string {
    const match = /^\/\*\*([\s\S]*?)\*\//.exec(this.#source.getFullText())

    return (match?.[1] ?? '')
      .split('\n')
      .map((line) => line.replace(/^\s*\* ?/, ''))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()
  }

  /** An interface: each property is a field. */
  section(
    id: string,
    title: string,
    typeName: string,
  ): Result.Result<YamlReferenceSection, YamlReferenceError> {
    const declaration = this.#declarations.get(typeName)
    if (!declaration || !ts.isInterfaceDeclaration(declaration)) {
      return Result.fail(new YamlReferenceError({ details: `${typeName} is not an interface` }))
    }

    return Result.succeed(
      YamlReferenceSection.seal({
        id,
        title,
        description: this.#documentation(declaration),
        fields: declaration.members.filter(ts.isPropertySignature).map((member) =>
          YamlReferenceField.seal({
            name: member.name.getText(this.#source),
            type: this.#typeText(member.type),
            description: this.#documentation(member),
            required: !member.questionToken,
            values: this.#literalValues(member.type),
          }),
        ),
      }),
    )
  }

  /** A type alias, as a field of the section that lists the value types. */
  valueType(name: string): Result.Result<YamlReferenceField, YamlReferenceError> {
    const declaration = this.#declarations.get(name)
    if (!declaration || !ts.isTypeAliasDeclaration(declaration)) {
      return Result.fail(new YamlReferenceError({ details: `${name} is not a type alias` }))
    }

    return Result.succeed(
      YamlReferenceField.seal({
        name,
        type: this.#typeText(declaration.type),
        description: this.#documentation(declaration),
        required: false,
        values: undefined,
      }),
    )
  }

  #documentation(node: ts.Node & { name: ts.Node }): string {
    const symbol = this.#checker.getSymbolAtLocation(node.name)

    return symbol
      ? ts.displayPartsToString(symbol.getDocumentationComment(this.#checker)).trim()
      : ''
  }

  /** The type as written, without `readonly`, so a field reads as the YAML is written. */
  #typeText(type: ts.TypeNode | undefined): string {
    return (type?.getText(this.#source) ?? 'unknown')
      .replace(/\breadonly\s+/g, '')
      .replace(
        /\b(Group|RoutingDomain|Connection|Segment|Node|Redundancy|Link)Id\b/g,
        (_, name: string) => idWords(name),
      )
      .replace(/\s+/g, ' ')
  }

  #literalValues(type: ts.TypeNode | undefined): string[] | undefined {
    if (!type) return undefined

    const parts = ts.isUnionTypeNode(type) ? [...type.types] : [type]

    return parts.every(ts.isLiteralTypeNode)
      ? parts.map((part) => part.getText(this.#source))
      : undefined
  }
}

/**
 * Describes the network YAML from the input model's types: each interface is a section, each
 * property a field, and the TSDoc comments are the descriptions.
 */
export async function buildYamlReference(
  repoRoot: string,
): Result.ResultAsync<YamlReferenceModel, YamlReferenceError | ModelReadError> {
  const types = readInputTypes(repoRoot)
  if (Result.isFailure(types)) return types

  const sections = Result.sequence(
    SECTIONS.map(({ id, title, type }) => types.value.section(id, title, type)),
  )
  if (Result.isFailure(sections)) return sections

  const valueTypes = Result.sequence(VALUE_TYPES.map((name) => types.value.valueType(name)))
  if (Result.isFailure(valueTypes)) return valueTypes

  const examplePath = path.join(repoRoot, EXAMPLE_FILE)
  const example = await Result.try({
    try: () => readFile(examplePath, 'utf8'),
    catch: (cause) => new ModelReadError({ filePath: examplePath, cause }),
  })
  if (Result.isFailure(example)) return example

  return Result.succeed(
    YamlReferenceModel.seal({
      title: 'Shumoku YAML',
      description: types.value.description(),
      sections: [
        ...sections.value,
        YamlReferenceSection.seal({
          id: 'value-types',
          title: 'Value types',
          description: 'Shapes that fields above refer to by name.',
          fields: valueTypes.value,
        }),
      ],
      example: YamlReferenceExample.seal({ file: EXAMPLE_FILE, contents: example.value }),
      source: SourceLocation.seal({
        file: SCHEMA_FILE,
        url: `https://github.com/konoe-akitoshi/shumoku/blob/main/${SCHEMA_FILE}`,
      }),
    }),
  )
}

function readInputTypes(repoRoot: string): Result.Result<InputTypes, YamlReferenceError> {
  const schemaPath = path.join(repoRoot, SCHEMA_FILE)
  const program = ts.createProgram([schemaPath], {
    strict: true,
    target: ts.ScriptTarget.ES2022,
  })
  const source = program.getSourceFile(schemaPath)
  if (!source) return Result.fail(new YamlReferenceError({ details: 'file not found' }))

  return Result.succeed(new InputTypes(program.getTypeChecker(), source))
}

/** An id type reads as what it names: `NodeId` → `node id`. */
function idWords(name: string): string {
  return `${name.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()} id`
}
