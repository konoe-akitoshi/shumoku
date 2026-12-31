import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { sampleNetworkYaml } from '../fixtures/index.js'
import { readNetworkModel, writeNetworkModel } from './network-yaml.js'

// The network YAML the repository keeps: every input fixture that reads, the examples and the
// sample network. Each must read back as the same configuration after it is written.
const dir = (path: string) => new URL(path, import.meta.url)
const yamlIn = (path: string) =>
  readdirSync(dir(path))
    .filter((file) => file.endsWith('.yaml'))
    .sort()
    .map((file) => [`${path}${file}`, readFileSync(dir(`${path}${file}`), 'utf8')] as const)

const saved = [
  ...yamlIn('../input/fixtures/pass/'),
  ...yamlIn('../../../../../examples/'),
  ['sample', sampleNetworkYaml] as const,
]

describe('network YAML', () => {
  it.each(saved)('reads %s back as written', (_, text) => {
    const { config } = readNetworkModel(text)
    expect(readNetworkModel(writeNetworkModel({ config })).config).toEqual(config)
  })

  it('keeps a string that looks like another scalar a string when written and read', () => {
    const labels = ['yes', 'no', 'on', 'off', 'true', 'null', '~', '1.0', '0x10', '1e3', '.inf']
    const more = ['2024-01-01', '12:30', '?/sw-16', '- x', '#x', 'a: b', ' lead']
    const config = {
      nodes: [...labels, ...more].map((label, i) => ({ id: `n${i}`, label })),
      links: [],
    }
    const { config: read } = readNetworkModel(writeNetworkModel({ config }))
    expect(read.nodes.map((n) => n.label)).toEqual([...labels, ...more])
  })

  it('reads a date as the string written, not as a Date', () => {
    const { config } = readNetworkModel('nodes:\n  - { id: a, label: 2024-01-01 }\nlinks: []\n')
    expect(config.nodes[0]?.label).toBe('2024-01-01')
  })
})
