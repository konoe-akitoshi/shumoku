import assert from 'node:assert/strict'
import { readdir } from 'node:fs/promises'
import path from 'node:path'
import { Result } from '@praha/byethrow'
import { describe, test } from 'vitest'
import { loadCliReference } from './cli'
import { loadCoreReference } from './core'
import { loadPluginsReference } from './plugins'
import { loadServerApiReference } from './server-api'
import { loadYamlReference } from './yaml'

const repoRoot = path.resolve(import.meta.dirname, '../../../../../..')

describe('references built from the repository', () => {
  test('describes the functions the renderer exports, with those it re-exports from core', async () => {
    const model = Result.unwrap(await loadCoreReference(repoRoot))
    assert.equal(model.package.name, '@shumoku/renderer/static')

    const own = model.symbols.find(({ name }) => name === 'renderNetworkSvg')
    assert.match(own?.source.url ?? '', /\/libs\/@shumoku\/renderer\/src\/static\.ts#L\d+$/)
    assert.deepEqual(
      own?.parameters.map(({ name, type, optional }) => ({ name, type, optional })),
      [
        { name: 'model', type: 'NetworkModel', optional: false },
        { name: 'options', type: 'NetworkSvgOptions', optional: true },
      ],
    )

    const fromCore = model.symbols.find(({ name }) => name === 'readNetworkModel')
    assert.match(fromCore?.source.file ?? '', /^libs\/@shumoku\/core\/src\//)
    assert.notEqual(fromCore?.summary, '')
  })

  test('describes the render command and its options', async () => {
    const model = Result.unwrap(await loadCliReference(repoRoot))
    assert.equal(model.package.name, '@shumoku/cli')

    const format = model.commands
      .find(({ name }) => name === 'render')
      ?.options.find(({ name }) => name === 'format')
    assert.deepEqual(format?.choices, ['svg', 'html', 'png'])
  })

  test('describes the YAML input types, with ids in words and the value types last', async () => {
    const model = Result.unwrap(await loadYamlReference(repoRoot))
    assert.equal(model.sections[0]?.title, 'Document')
    assert.equal(model.sections.at(-1)?.id, 'value-types')
    assert.notEqual(model.example.contents, '')

    const types = model.sections.flatMap(({ fields }) => fields.map(({ type }) => type))
    assert.ok(types.some((type) => type.includes('node id')))
    assert.ok(types.every((type) => !/\breadonly\b|\bNodeId\b/.test(type)))
  })

  test('describes the Server API operations under the server prefix, sorted by id', async () => {
    const model = Result.unwrap(await loadServerApiReference(repoRoot))
    const ids = model.operations.map(({ id }) => id)
    assert.deepEqual(
      ids,
      ids.toSorted((left, right) => left.localeCompare(right)),
    )

    const topologies = model.operations.find(
      ({ method, path: route }) => method === 'GET' && route === '/api/topologies',
    )
    assert.ok(topologies?.responses.some(({ status, schema }) => status === '200' && schema))
  })

  test('describes every bundled plugin and the manual source, with secrets marked', async () => {
    const model = Result.unwrap(await loadPluginsReference(repoRoot))
    const directories = await readdir(path.join(repoRoot, 'libs/plugins'), { withFileTypes: true })
    assert.equal(
      model.plugins.length,
      directories.filter((entry) => entry.isDirectory()).length + 1,
    )

    const netbox = model.plugins.find(({ type }) => type === 'netbox')
    assert.equal(netbox?.source.file, 'libs/plugins/netbox/src/index.ts')
    assert.ok(netbox?.config.some(({ secret }) => secret))
  })

  test('returns a typed failure when the sources are missing', async () => {
    const missing = path.join(import.meta.dirname, 'missing')
    const yaml = await loadYamlReference(missing)
    assert.equal(Result.isFailure(yaml) && yaml.error.name, 'YamlReferenceError')

    const cli = await loadCliReference(missing)
    assert.equal(Result.isFailure(cli) && cli.error.name, 'ModelReadError')

    const plugins = await loadPluginsReference(missing)
    assert.equal(Result.isFailure(plugins) && plugins.error.name, 'ModelReadError')
  })
})
