import assert from 'node:assert/strict'
import { Result } from '@praha/byethrow'
import { describe, test } from 'vitest'
import {
  CliCommand,
  CliCommandInput,
  CliOption,
  CliReferenceModel,
  LineSourceLocation,
  PackageInfo,
  PackageReferenceModel,
  PluginsReferenceModel,
  ReferenceParameter,
  ReferenceSymbol,
  ServerApiInfo,
  ServerReferenceModel,
  SourceLocation,
  YamlReferenceExample,
  YamlReferenceField,
  YamlReferenceModel,
  YamlReferenceSection,
} from '#lib/domain/reference.js'
import { ServerDocsChannel } from '#lib/domain/server-docs.js'
import { Lang } from '#lib/domain/site.js'
import { cliCommandContent } from './cli/cli'
import { coreIndexContent, coreSymbolContent } from './core/core'
import { pluginDetailContent, pluginIndexContent } from './plugins/plugins'
import {
  groupOperationsByTag,
  serverApiIndexContent,
  serverApiOperationContent,
} from './server-api/server-api'
import { yamlReferenceContent } from './yaml/yaml'

const en = Lang.seal('en')
const ja = Lang.seal('ja')

describe('reference content generators', () => {
  test('generates CLI command Markdown and search text from the command model', () => {
    const model = CliReferenceModel.seal({
      package: PackageInfo.seal({ name: '@shumoku/cli', version: '0.3.2' }),
      source: SourceLocation.seal({
        file: 'apps/cli/src/command.ts',
        url: 'https://example.com/command.ts',
      }),
      commands: [
        CliCommand.seal({
          name: 'render',
          summary: 'Render a network YAML',
          usage: 'shumoku render [options] <input>',
          input: CliCommandInput.seal({ name: '<input>', description: ['Network YAML file'] }),
          options: [
            CliOption.seal({
              name: 'format',
              short: 'f',
              type: 'string',
              valueName: 'type',
              description: 'Output format',
              choices: ['svg', 'html'],
              defaultValue: 'svg',
              group: 'output',
            }),
          ],
          examples: ['shumoku render net.yaml -o out.svg'],
        }),
      ],
    })
    const command = model.commands[0]
    assert.ok(command)
    const content = cliCommandContent(en, '/en/cli/commands/render', model, command)
    assert.match(content.markdown, /`-f, --format <type>`/)
    assert.match(content.markdown, /svg \\\| html/)
    assert.equal(content.sections.length, 1)
    assert.match(content.sections[0]?.text ?? '', /Render a network YAML.*--format <type>/)
  })

  test('generates Core API index and symbol content with absolute links', () => {
    const model = PackageReferenceModel.seal({
      package: PackageInfo.seal({ name: '@shumoku/renderer/static', version: '0.3.2' }),
      symbols: [
        ReferenceSymbol.seal({
          id: 'readNetworkModel',
          name: 'readNetworkModel',
          kind: 'function',
          summary: 'Reads YAML.',
          signature: 'readNetworkModel(text: string): NetworkModel',
          parameters: [
            ReferenceParameter.seal({
              name: 'text',
              type: 'string',
              description: '',
              optional: false,
              defaultValue: undefined,
            }),
          ],
          returns: 'NetworkModel',
          source: LineSourceLocation.seal({
            file: 'a.ts',
            line: 10,
            url: 'https://example.com/a.ts#L10',
          }),
        }),
      ],
    })
    const index = coreIndexContent(
      en,
      '/en/library/api',
      model,
      (name) => `/en/library/api/${name}`,
    )
    assert.match(index.markdown, /https:\/\/docs\.shumoku\.dev\/en\/library\/api\/readNetworkModel/)
    const symbol = model.symbols[0]
    assert.ok(symbol)
    const detail = coreSymbolContent(ja, '/ja/library/api/readNetworkModel', model, symbol)
    assert.match(detail.markdown, /## パラメーター/)
    assert.match(detail.sections[0]?.text ?? '', /NetworkModel/)
  })

  test('generates YAML, Server API, and Plugin content including non-stable notices', () => {
    const yaml = yamlReferenceContent(
      en,
      '/en/library/yaml',
      YamlReferenceModel.seal({
        title: 'YAML',
        description: 'desc',
        sections: [
          YamlReferenceSection.seal({
            id: 'doc',
            title: 'Document',
            description: 'Root object',
            fields: [
              YamlReferenceField.seal({
                name: 'nodes',
                type: 'Node[]',
                description: 'Devices',
                required: true,
                values: undefined,
              }),
            ],
          }),
        ],
        example: YamlReferenceExample.seal({ file: 'example.yaml', contents: 'nodes: []' }),
        source: SourceLocation.seal({ file: 'model.ts', url: 'https://example.com/model.ts' }),
      }),
    )
    assert.match(yaml.markdown, /## Document/)
    assert.match(yaml.sections[0]?.text ?? '', /nodes Node\[\] Devices yes/)

    const serverModel = Result.unwrap(
      ServerReferenceModel.fromRaw(
        {
          schemaVersion: 1,
          api: { title: 'Server API', version: '0.1.0', description: '' },
          operations: [
            {
              id: 'getSystem',
              method: 'GET',
              path: '/api/system',
              summary: 'System info',
              tags: ['System'],
              authentication: ['bearerAuth'],
              responses: [{ status: '200', description: 'OK', schema: 'SystemInfo' }],
              source: { file: 'openapi.json', url: 'https://example.com/openapi.json' },
            },
          ],
        },
        'server',
      ),
    )
    assert.deepEqual(
      groupOperationsByTag(serverModel.operations).map(([tag]) => tag),
      ['System'],
    )
    const apiIndex = serverApiIndexContent(
      en,
      '/en/server/next/api',
      serverModel,
      (id) => `/en/server/next/api/${id}`,
      ServerDocsChannel.seal('development'),
    )
    assert.match(apiIndex.markdown, /currently in development/)
    assert.match(
      apiIndex.markdown,
      /https:\/\/docs\.shumoku\.dev\/en\/server\/next\/api\/getSystem/,
    )

    const op = serverModel.operations[0]
    assert.ok(op)
    const opContent = serverApiOperationContent(
      en,
      '/en/server/0.0.2/api/getSystem',
      ServerApiInfo.seal({ title: 'Server API', version: '0.0.2', description: '' }),
      op,
      ServerDocsChannel.seal('stable'),
    )
    assert.doesNotMatch(opContent.markdown, /currently in development/)
    assert.match(opContent.sections[0]?.text ?? '', /GET \/api\/system.*bearerAuth/)

    const pluginsModel = Result.unwrap(
      PluginsReferenceModel.fromRaw(
        {
          schemaVersion: 1,
          plugins: [
            {
              type: 'prometheus',
              displayName: 'Prometheus',
              description: 'Metrics',
              capabilities: ['metrics', 'alerts'],
              webhook: false,
              config: [
                {
                  name: 'url',
                  type: 'string',
                  title: 'URL',
                  required: true,
                  secret: false,
                  help: 'Base URL',
                },
              ],
              options: [],
              source: { file: 'index.ts', url: 'https://example.com/index.ts' },
            },
          ],
        },
        'plugins',
      ),
    )
    const plugin = pluginsModel.plugins[0]
    assert.ok(plugin)
    const pluginIdx = pluginIndexContent(
      en,
      '/en/server/next/plugins',
      pluginsModel,
      (type) => `/en/server/next/plugins/${type}`,
      ServerDocsChannel.seal('beta'),
    )
    assert.match(pluginIdx.markdown, /prerelease Server build/)
    const pluginDet = pluginDetailContent(
      en,
      '/en/server/next/plugins/prometheus',
      plugin,
      ServerDocsChannel.seal('beta'),
    )
    assert.match(pluginDet.markdown, /`url` \(required\)/)
    assert.match(pluginDet.sections[0]?.text ?? '', /Base URL/)
  })

  test('returns SchemaParseError on invalid model input', () => {
    const result = ServerReferenceModel.fromRaw({ schemaVersion: 999 }, 'server')
    assert.equal(Result.isFailure(result), true)
    if (Result.isFailure(result)) {
      assert.equal(result.error.name, 'SchemaParseError')
      assert.equal(result.error.context, 'server')
    }
  })
})
