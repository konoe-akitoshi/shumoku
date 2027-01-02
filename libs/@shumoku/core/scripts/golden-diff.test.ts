// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only
// For commercial licensing, contact: contact@shumoku.dev

import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { DrawingScene as Scene } from '../src/index.js'
import {
  type GoldenCase,
  sceneHash,
  sceneOf,
  sceneSummary,
} from '../src/tests/helpers/drawing/cases.js'
import {
  diffGoldenSets,
  diffScenes,
  dumpGoldenScenes,
  filterGoldenCases,
  formatDiffReport,
  loadGoldenDump,
  parseCliArgs,
  runCli,
  safeCaseFileName,
  writeChangedScenes,
} from './golden-diff-lib.js'

const SIMPLE_YAML_A = `
nodes:
  - id: r1
    type: router
  - id: sw1
    type: l2-switch
links:
  - endpoints: [{ node: r1 }, { node: sw1 }]
`

const SIMPLE_YAML_B = `
nodes:
  - id: r1
    type: router
  - id: sw1
    type: l2-switch
  - id: sw2
    type: l2-switch
links:
  - endpoints: [{ node: r1 }, { node: sw1 }]
  - endpoints: [{ node: r1 }, { node: sw2 }]
`

function baseScene(): Scene {
  return {
    bounds: { x: 0, y: 0, width: 300, height: 200 },
    nodes: [
      {
        node: { id: 'r1', label: 'Router 1' },
        box: { x: 10, y: 20, width: 100, height: 40 },
      },
      {
        node: { id: 'sw1', label: 'Switch 1' },
        box: { x: 10, y: 100, width: 100, height: 40 },
        header: 24,
      },
    ],
    groups: [
      {
        group: { id: 'g1', label: 'Core' },
        box: { x: 0, y: 0, width: 150, height: 160 },
        depth: 0,
      },
    ],
    wires: [
      {
        link: {
          id: 'l1',
          from: { node: 'r1', port: 'p1' },
          to: { node: 'sw1', port: 'p1' },
        },
        points: [
          { x: 60, y: 60 },
          { x: 60, y: 100 },
        ],
        radii: [0, 0],
        stroke: 4,
        label: { x: 60, y: 80 },
      },
    ],
    ports: [
      {
        id: 'p1',
        nodeId: 'r1',
        name: 'eth0',
        label: 'eth0',
        row: 0,
        at: { x: 60, y: 60 },
        side: 'bottom',
      },
    ],
    captions: [{ nodeId: 'r1', side: 'bottom', text: 'eth', at: { x: 10, y: 60 } }],
    hulls: [
      {
        members: ['r1', 'sw1'],
        kind: 'ha',
        box: { x: 5, y: 15, width: 110, height: 130 },
        boxes: [{ x: 10, y: 20, width: 100, height: 40 }],
        seams: [80],
      },
    ],
    inner: [
      {
        host: 'sw1',
        link: {
          from: { node: 'sw1', port: 'v0' },
          to: { node: 'vm1', port: 'v0' },
        },
      },
    ],
    issues: [{ code: 'unknown-boundary', id: 'missing-node' }],
  }
}

describe('parseCliArgs', () => {
  it('handles help flags and empty args', () => {
    expect(parseCliArgs([])).toEqual({ kind: 'help' })
    expect(parseCliArgs(['--help'])).toEqual({ kind: 'help' })
    expect(parseCliArgs(['-h'])).toEqual({ kind: 'help' })
    expect(parseCliArgs(['diff', '--help'])).toEqual({ kind: 'help' })
  })

  it('parses dump arguments', () => {
    expect(parseCliArgs(['dump', '/tmp/out'])).toEqual({ kind: 'dump', dir: '/tmp/out' })
    expect(parseCliArgs(['--', 'dump', '/tmp/out', '--case', 'random:1'])).toEqual({
      kind: 'dump',
      dir: '/tmp/out',
      casePattern: 'random:1',
    })
    expect(parseCliArgs(['dump', '/tmp/out', '--case', 'random:1'])).toEqual({
      kind: 'dump',
      dir: '/tmp/out',
      casePattern: 'random:1',
    })
    expect(parseCliArgs(['dump', '/tmp/out', '--case=sample'])).toEqual({
      kind: 'dump',
      dir: '/tmp/out',
      casePattern: 'sample',
    })
  })

  it('parses diff arguments with all options', () => {
    expect(parseCliArgs(['diff', '/tmp/before'])).toEqual({
      kind: 'diff',
      beforeDir: '/tmp/before',
      json: false,
    })
    expect(
      parseCliArgs([
        'diff',
        '/tmp/before',
        '/tmp/after',
        '--case',
        'examples/',
        '--json',
        '--write-changed',
        '/tmp/changed',
      ]),
    ).toEqual({
      kind: 'diff',
      beforeDir: '/tmp/before',
      afterDir: '/tmp/after',
      casePattern: 'examples/',
      json: true,
      writeChangedDir: '/tmp/changed',
    })
    expect(parseCliArgs(['diff', '/tmp/before', '--write-changed=/tmp/c'])).toEqual({
      kind: 'diff',
      beforeDir: '/tmp/before',
      json: false,
      writeChangedDir: '/tmp/c',
    })
  })

  it('rejects invalid CLI invocations', () => {
    expect(parseCliArgs(['unknown']).kind).toBe('error')
    expect(parseCliArgs(['dump']).kind).toBe('error')
    expect(parseCliArgs(['dump', 'a', 'b']).kind).toBe('error')
    expect(parseCliArgs(['dump', 'a', '--case']).kind).toBe('error')
    expect(parseCliArgs(['dump', 'a', '--bogus']).kind).toBe('error')
    expect(parseCliArgs(['diff']).kind).toBe('error')
    expect(parseCliArgs(['diff', 'a', 'b', 'c']).kind).toBe('error')
    expect(parseCliArgs(['diff', 'a', '--write-changed']).kind).toBe('error')
    expect(parseCliArgs(['diff', 'a', '--unknown']).kind).toBe('error')
  })
})

describe('safeCaseFileName and filterGoldenCases', () => {
  it('produces deterministic safe filenames', () => {
    expect(safeCaseFileName('sample')).toBe('sample')
    expect(safeCaseFileName('examples/office.yaml')).toBe('examples__office.yaml')
    expect(safeCaseFileName('random:1')).toBe('random--1')
  })

  it('filters by exact and substring match', () => {
    const cases: GoldenCase[] = [
      ['sample', SIMPLE_YAML_A, []],
      ['examples/office.yaml', SIMPLE_YAML_A, []],
      ['random:1', SIMPLE_YAML_A, []],
    ]
    expect(filterGoldenCases(cases).map(([n]) => n)).toEqual([
      'sample',
      'examples/office.yaml',
      'random:1',
    ])
    expect(filterGoldenCases(cases, 'sample').map(([n]) => n)).toEqual(['sample'])
    expect(filterGoldenCases(cases, 'office').map(([n]) => n)).toEqual(['examples/office.yaml'])
  })
})

describe('diffScenes', () => {
  it('returns an empty diff for identical scenes', () => {
    const before = baseScene()
    const after = baseScene()
    const diff = diffScenes(before, after)

    expect(diff.bounds).toBeNull()
    expect(diff.maxCoordDelta).toBe(0)
    expect(diff.nodes).toEqual({ added: [], removed: [], changed: [] })
    expect(diff.groups).toEqual({ added: [], removed: [], changed: [] })
    expect(diff.wires).toEqual({ added: [], removed: [], changed: [] })
    expect(diff.ports).toEqual({ added: [], removed: [], changed: [] })
    expect(diff.captions).toEqual({ added: [], removed: [], changed: [] })
    expect(diff.hulls).toEqual({ added: [], removed: [], changed: [] })
    expect(diff.inner).toEqual({ added: [], removed: [], changed: [] })
    expect(diff.issues).toEqual({ added: [], removed: [], changed: [] })
  })

  it('detects bounds, nodes, groups, wires, ports, captions, hulls, inner, and issues changes', () => {
    const before = baseScene()
    const after = baseScene()

    after.bounds = { x: 0, y: 0, width: 320, height: 210 }
    after.nodes = [
      {
        node: { id: 'r1', label: 'Router 1 Updated' },
        box: { x: 25, y: 20, width: 100, height: 45 },
      },
      {
        node: { id: 'sw2', label: 'Switch 2' },
        box: { x: 140, y: 100, width: 100, height: 40 },
      },
    ]
    after.groups = [
      {
        group: { id: 'g1', label: 'Core' },
        box: { x: 0, y: 0, width: 180, height: 160 },
        depth: 1,
      },
    ]
    after.wires = [
      {
        link: {
          id: 'l1',
          from: { node: 'r1', port: 'p1' },
          to: { node: 'sw1', port: 'p1' },
        },
        points: [
          { x: 60, y: 60 },
          { x: 60, y: 80 },
          { x: 65, y: 100 },
        ],
        radii: [0, 4, 0],
        stroke: 6,
        label: { x: 62, y: 80 },
      },
    ]
    after.ports = [
      {
        id: 'p1',
        nodeId: 'r1',
        name: 'eth0',
        label: 'e0',
        row: 1,
        at: { x: 61, y: 60 },
        side: 'right',
      },
    ]
    after.captions = [{ nodeId: 'r1', side: 'bottom', text: 'ge', at: { x: 12, y: 60 } }]
    after.hulls = [
      {
        members: ['r1', 'sw1'],
        kind: 'ha',
        box: { x: 5, y: 15, width: 120, height: 130 },
        boxes: [{ x: 10, y: 20, width: 100, height: 40 }],
        seams: [82],
      },
    ]
    after.inner = []
    after.issues = [
      {
        code: 'no-route',
        link: { from: { node: 'r1', port: 'p2' }, to: { node: 'sw2', port: 'p2' } },
      },
    ]

    const diff = diffScenes(before, after)

    expect(diff.bounds).toEqual({ dx: 0, dy: 0, dw: 20, dh: 10 })
    expect(diff.nodes.added).toEqual(['sw2'])
    expect(diff.nodes.removed).toEqual(['sw1'])
    expect(diff.nodes.changed).toEqual([
      {
        id: 'r1',
        box: { dx: 15, dy: 0, dw: 0, dh: 5 },
        metadataChanged: true,
      },
    ])
    expect(diff.groups.changed).toEqual([
      {
        id: 'g1',
        box: { dx: 0, dy: 0, dw: 30, dh: 0 },
        depth: { before: 0, after: 1 },
      },
    ])
    expect(diff.wires.changed).toEqual([
      {
        key: 'l1',
        points: { beforeCount: 2, afterCount: 3, maxDelta: 20 },
        radiiChanged: true,
        radiiMaxDelta: 4,
        stroke: { before: 4, after: 6 },
        label: { dx: 2, dy: 0 },
      },
    ])
    expect(diff.ports.changed).toEqual([
      {
        key: 'r1:p1',
        at: { dx: 1, dy: 0 },
        side: { before: 'bottom', after: 'right' },
        row: { before: 0, after: 1 },
        metadataChanged: true,
      },
    ])
    expect(diff.captions.changed).toEqual([
      {
        key: 'r1:bottom',
        at: { dx: 2, dy: 0 },
        text: { before: 'eth', after: 'ge' },
      },
    ])
    expect(diff.hulls.changed).toEqual([
      {
        key: 'ha:r1,sw1',
        box: { dx: 0, dy: 0, dw: 10, dh: 0 },
        seamsChanged: { beforeCount: 1, afterCount: 1, maxDelta: 2 },
      },
    ])
    expect(diff.inner.removed).toEqual(['sw1:sw1:v0->vm1:v0'])
    expect(diff.issues.added).toEqual(['no-route:r1:p2->sw2:p2'])
    expect(diff.issues.removed).toEqual(['unknown-boundary:missing-node'])
    expect(diff.maxCoordDelta).toBe(30)
  })

  it('surfaces tiny floating-point drift in wire points and maxCoordDelta', () => {
    const before = baseScene()
    const after = baseScene()
    const firstWire = after.wires[0]
    if (!firstWire) {
      throw new Error('expected wire')
    }
    firstWire.points = [
      { x: 60 + 1e-13, y: 60 },
      { x: 60, y: 100 },
    ]

    const diff = diffScenes(before, after)

    expect(diff.wires.changed).toHaveLength(1)
    expect(diff.wires.changed[0]?.points?.beforeCount).toBe(2)
    expect(diff.wires.changed[0]?.points?.afterCount).toBe(2)
    expect(diff.maxCoordDelta).toBeGreaterThan(0)
    expect(diff.maxCoordDelta).toBeLessThan(1e-12)
  })

  it('uses deterministic fallback keys for wires without link.id including parallel links', () => {
    const before = baseScene()
    const after = baseScene()
    const link = { from: { node: 'r1', port: 'p1' }, to: { node: 'sw1', port: 'p1' } }
    before.wires = [
      {
        link,
        points: [
          { x: 0, y: 0 },
          { x: 0, y: 10 },
        ],
        radii: [0, 0],
        stroke: 4,
        label: { x: 0, y: 5 },
      },
      {
        link,
        points: [
          { x: 4, y: 0 },
          { x: 4, y: 10 },
        ],
        radii: [0, 0],
        stroke: 4,
        label: { x: 4, y: 5 },
      },
    ]
    after.wires = [
      before.wires[0],
      {
        link,
        points: [
          { x: 8, y: 0 },
          { x: 8, y: 10 },
        ],
        radii: [0, 0],
        stroke: 4,
        label: { x: 8, y: 5 },
      },
    ]

    const diff = diffScenes(before, after)

    expect(diff.wires.changed).toEqual([
      {
        key: 'r1:p1->sw1:p1#2',
        points: { beforeCount: 2, afterCount: 2, maxDelta: 4 },
        label: { dx: 4, dy: 0 },
      },
    ])
  })
})

describe('dump, load, diff, writeChanged, and CLI runner', () => {
  const tempDirs: string[] = []

  const makeTempDir = () => {
    const dir = mkdtempSync(join(tmpdir(), 'shumoku-golden-diff-'))
    tempDirs.push(dir)
    return dir
  }

  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('dumps manifest and scenes matching sceneSummary and round-trips cleanly', () => {
    const outDir = makeTempDir()
    const customCases: GoldenCase[] = [
      ['case/a', SIMPLE_YAML_A, []],
      ['case:b', SIMPLE_YAML_B, []],
    ]

    const manifest = dumpGoldenScenes(outDir, { cases: customCases })
    const expectedA = sceneSummary(sceneOf(SIMPLE_YAML_A, []))

    expect(manifest.cases['case/a']).toEqual({
      file: 'scenes/case__a.json',
      hash: expectedA.hash,
      nodes: expectedA.nodes,
      groups: expectedA.groups,
      wires: expectedA.wires,
      bounds: expectedA.bounds,
    })

    const loaded = loadGoldenDump(outDir)
    expect(loaded.size).toBe(2)
    expect(loaded.get('case/a')?.hash).toBe(expectedA.hash)

    const report = diffGoldenSets(loaded, loaded)
    expect(report).toEqual({
      totalBefore: 2,
      totalAfter: 2,
      unchanged: 2,
      added: [],
      removed: [],
      changed: [],
    })
    expect(formatDiffReport(report)).toBe('No differences across 2 case(s).')
  })

  it('writes before/after JSONs only for changed cases and formats readable output', () => {
    const beforeDir = makeTempDir()
    const afterDir = makeTempDir()
    const changedDir = makeTempDir()

    const beforeCases: GoldenCase[] = [
      ['same', SIMPLE_YAML_A, []],
      ['modified', SIMPLE_YAML_A, []],
      ['removed', SIMPLE_YAML_A, []],
    ]
    const afterCases: GoldenCase[] = [
      ['same', SIMPLE_YAML_A, []],
      ['modified', SIMPLE_YAML_B, []],
      ['added', SIMPLE_YAML_B, []],
    ]

    dumpGoldenScenes(beforeDir, { cases: beforeCases })
    dumpGoldenScenes(afterDir, { cases: afterCases })

    const before = loadGoldenDump(beforeDir)
    const after = loadGoldenDump(afterDir)
    const report = diffGoldenSets(before, after)

    expect(report.unchanged).toBe(1)
    expect(report.added).toEqual(['added'])
    expect(report.removed).toEqual(['removed'])
    expect(report.changed.map((c) => c.name)).toEqual(['modified'])

    writeChangedScenes(changedDir, report, before, after)

    expect(existsSync(join(changedDir, 'before', 'modified.json'))).toBe(true)
    expect(existsSync(join(changedDir, 'after', 'modified.json'))).toBe(true)
    expect(existsSync(join(changedDir, 'before', 'same.json'))).toBe(false)
    expect(existsSync(join(changedDir, 'after', 'added.json'))).toBe(false)

    const text = formatDiffReport(report)
    expect(text).toContain('1 changed, 1 added, 1 removed, 1 unchanged')
    expect(text).toContain('+ added')
    expect(text).toContain('- removed')
    expect(text).toContain('~ modified')
  })

  it('returns exit codes 0 (no diff), 1 (diff), and 2 (errors) via runCli', () => {
    const beforeDir = makeTempDir()
    const afterDir = makeTempDir()
    const casesA: GoldenCase[] = [['alpha', SIMPLE_YAML_A, []]]
    const casesB: GoldenCase[] = [['alpha', SIMPLE_YAML_B, []]]

    let out = ''
    let err = ''
    const capture = {
      stdout: (s: string) => {
        out += s
      },
      stderr: (s: string) => {
        err += s
      },
    }

    expect(runCli(['--help'], capture)).toBe(0)
    expect(out).toContain('Usage:')

    out = ''
    expect(runCli(['dump', beforeDir], { ...capture, cases: casesA })).toBe(0)
    expect(out).toContain('Dumped 1 case(s)')

    out = ''
    expect(runCli(['diff', beforeDir], { ...capture, cases: casesA })).toBe(0)
    expect(out).toContain('No differences')

    out = ''
    expect(runCli(['dump', afterDir], { ...capture, cases: casesB })).toBe(0)

    out = ''
    expect(runCli(['diff', beforeDir, afterDir, '--json'], capture)).toBe(1)
    const parsed = JSON.parse(out) as { changed: { name: string }[] }
    expect(parsed.changed).toHaveLength(1)
    expect(parsed.changed[0]?.name).toBe('alpha')

    err = ''
    expect(runCli(['diff', join(beforeDir, 'does-not-exist')], capture)).toBe(2)
    expect(err).toContain('Error:')

    err = ''
    expect(runCli(['invalid-cmd'], capture)).toBe(2)
    expect(err).toContain('Unknown command')

    // Verify scene hash matches golden hash after manual edit in dumped JSON
    const scenePath = join(afterDir, 'scenes', 'alpha.json')
    const scene = JSON.parse(readFileSync(scenePath, 'utf8')) as Scene
    expect(sceneHash(scene)).toBe(sceneSummary(sceneOf(SIMPLE_YAML_B, [])).hash)
    writeFileSync(join(afterDir, 'manifest.json'), '{"not": "valid"}', 'utf8')
    expect(runCli(['diff', afterDir], capture)).toBe(2)
  })
})
