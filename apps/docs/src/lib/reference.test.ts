import assert from 'node:assert/strict'
import { describe, test } from 'vitest'
import { cliCommandContent } from './reference/cli'
import { coreIndexContent, coreSymbolContent } from './reference/core'
import { pluginDetailContent, pluginIndexContent } from './reference/plugins'
import {
  groupOperationsByTag,
  serverApiIndexContent,
  serverApiOperationContent,
} from './reference/server-api'
import { yamlReferenceContent } from './reference/yaml'

describe('reference content generators', () => {
  test('generates CLI command Markdown and search text from the command model', () => {
    const model = {
      schemaVersion: 1 as const,
      package: { name: '@shumoku/cli', version: '0.3.2' },
      source: { file: 'apps/cli/src/command.ts', url: 'https://example.com/command.ts' },
      commands: [
        {
          name: 'render',
          summary: 'Render a network YAML',
          usage: 'shumoku render [options] <input>',
          input: { name: '<input>', description: ['Network YAML file'] },
          options: [
            {
              name: 'format',
              short: 'f',
              type: 'string' as const,
              valueName: 'type',
              description: 'Output format',
              choices: ['svg', 'html'],
              defaultValue: 'svg',
              group: 'output' as const,
            },
          ],
          examples: ['shumoku render net.yaml -o out.svg'],
        },
      ],
    }
    const command = model.commands[0]
    assert.ok(command)
    const content = cliCommandContent('en', '/en/cli/commands/render', model, command)
    assert.match(content.markdown, /`-f, --format <type>`/)
    assert.match(content.markdown, /svg \\\| html/)
    assert.equal(content.sections.length, 1)
    assert.match(content.sections[0]?.text ?? '', /Render a network YAML.*--format <type>/)
  })

  test('generates Core API index and symbol content with absolute links', () => {
    const model = {
      schemaVersion: 1 as const,
      package: { name: '@shumoku/renderer/static', version: '0.3.2' },
      symbols: [
        {
          id: 'readNetworkModel',
          name: 'readNetworkModel',
          kind: 'function' as const,
          summary: 'Reads YAML.',
          signature: 'readNetworkModel(text: string): NetworkModel',
          parameters: [{ name: 'text', type: 'string', description: '', optional: false }],
          returns: 'NetworkModel',
          source: { file: 'a.ts', line: 10, url: 'https://example.com/a.ts#L10' },
        },
      ],
    }
    const index = coreIndexContent(
      'en',
      '/en/library/api',
      model,
      (name) => `/en/library/api/${name}`,
    )
    assert.match(index.markdown, /https:\/\/docs\.shumoku\.dev\/en\/library\/api\/readNetworkModel/)
    const symbol = model.symbols[0]
    assert.ok(symbol)
    const detail = coreSymbolContent('ja', '/ja/library/api/readNetworkModel', model, symbol)
    assert.match(detail.markdown, /## パラメーター/)
    assert.match(detail.sections[0]?.text ?? '', /NetworkModel/)
  })

  test('generates YAML, Server API, and Plugin content including non-stable notices', () => {
    const yaml = yamlReferenceContent('en', '/en/library/yaml', {
      schemaVersion: 2,
      title: 'YAML',
      description: 'desc',
      sections: [
        {
          id: 'doc',
          title: 'Document',
          description: 'Root object',
          fields: [{ name: 'nodes', type: 'Node[]', description: 'Devices', required: true }],
        },
      ],
      example: { file: 'example.yaml', contents: 'nodes: []' },
      source: { file: 'model.ts', url: 'https://example.com/model.ts' },
    })
    assert.match(yaml.markdown, /## Document/)
    assert.match(yaml.sections[0]?.text ?? '', /nodes Node\[\] Devices yes/)

    const ops = [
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
    ]
    assert.deepEqual(
      groupOperationsByTag(ops).map(([tag]) => tag),
      ['System'],
    )
    const apiIndex = serverApiIndexContent(
      'en',
      '/en/server/next/api',
      {
        schemaVersion: 1,
        api: { title: 'Server API', version: '0.1.0', description: '' },
        operations: ops,
      },
      (id) => `/en/server/next/api/${id}`,
      'development',
    )
    assert.match(apiIndex.markdown, /currently in development/)
    assert.match(
      apiIndex.markdown,
      /https:\/\/docs\.shumoku\.dev\/en\/server\/next\/api\/getSystem/,
    )

    const op = ops[0]
    assert.ok(op)
    const opContent = serverApiOperationContent(
      'en',
      '/en/server/0.0.2/api/getSystem',
      { title: 'Server API', version: '0.0.2', description: '' },
      op,
      'stable',
    )
    assert.doesNotMatch(opContent.markdown, /currently in development/)
    assert.match(opContent.sections[0]?.text ?? '', /GET \/api\/system.*bearerAuth/)

    const plugin = {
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
    }
    const pluginIdx = pluginIndexContent(
      'en',
      '/en/server/next/plugins',
      { schemaVersion: 1, plugins: [plugin] },
      (type) => `/en/server/next/plugins/${type}`,
      'beta',
    )
    assert.match(pluginIdx.markdown, /prerelease Server build/)
    const pluginDet = pluginDetailContent(
      'en',
      '/en/server/next/plugins/prometheus',
      plugin,
      'beta',
    )
    assert.match(pluginDet.markdown, /`url` \(required\)/)
    assert.match(pluginDet.sections[0]?.text ?? '', /Base URL/)
  })
})
