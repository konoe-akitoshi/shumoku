// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only
// For commercial licensing, contact: contact@shumoku.dev

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Box, Point } from '../src/drawing/metrics.js'
import type { DrawingIssue, Scene, Side } from '../src/drawing/scene.js'
import {
  type GoldenCase,
  goldenCases,
  sceneOf,
  sceneSummary,
} from '../src/drawing/testing/cases.js'
import type { Link } from '../src/models/types.js'

const MAX_LIST_ITEMS = 20

export interface ManifestEntry {
  file: string
  hash: string
  nodes: number
  groups: number
  wires: number
  bounds: Box
}

export interface GoldenManifest {
  version: 1
  cases: Record<string, ManifestEntry>
}

export interface LoadedGoldenCase {
  name: string
  hash: string
  scene: Scene
}

export interface BoxDelta {
  dx: number
  dy: number
  dw: number
  dh: number
}

export interface PointDelta {
  dx: number
  dy: number
}

export interface NodeChange {
  id: string
  box?: BoxDelta
  header?: { before: number | undefined; after: number | undefined }
  metadataChanged?: boolean
}

export interface GroupChange {
  id: string
  box?: BoxDelta
  depth?: { before: number; after: number }
  metadataChanged?: boolean
}

export interface WireChange {
  key: string
  points?: {
    beforeCount: number
    afterCount: number
    maxDelta: number
  }
  radiiChanged?: boolean
  radiiMaxDelta?: number
  stroke?: { before: number; after: number }
  label?: PointDelta
  linkChanged?: boolean
}

export interface PortChange {
  key: string
  at?: PointDelta
  side?: { before: Side; after: Side }
  row?: { before: 0 | 1 | undefined; after: 0 | 1 | undefined }
  metadataChanged?: boolean
}

export interface CaptionChange {
  key: string
  at?: PointDelta
  text?: { before: string; after: string }
}

export interface HullChange {
  key: string
  box?: BoxDelta
  boxPresenceChanged?: boolean
  boxesChanged?: { beforeCount: number; afterCount: number; maxDelta: number }
  seamsChanged?: { beforeCount: number; afterCount: number; maxDelta: number }
}

export interface CollectionDiff<TChange> {
  added: string[]
  removed: string[]
  changed: TChange[]
}

export interface SceneDiff {
  bounds: BoxDelta | null
  nodes: CollectionDiff<NodeChange>
  groups: CollectionDiff<GroupChange>
  wires: CollectionDiff<WireChange>
  ports: CollectionDiff<PortChange>
  captions: CollectionDiff<CaptionChange>
  hulls: CollectionDiff<HullChange>
  inner: CollectionDiff<string>
  issues: CollectionDiff<string>
  maxCoordDelta: number
}

export interface ChangedCaseDiff {
  name: string
  beforeHash: string
  afterHash: string
  diff: SceneDiff
}

export interface GoldenDiffReport {
  totalBefore: number
  totalAfter: number
  unchanged: number
  added: string[]
  removed: string[]
  changed: ChangedCaseDiff[]
}

export type CliCommand =
  | { kind: 'help' }
  | { kind: 'dump'; dir: string; casePattern?: string }
  | {
      kind: 'diff'
      beforeDir: string
      afterDir?: string
      casePattern?: string
      json: boolean
      writeChangedDir?: string
    }
  | { kind: 'error'; message: string }

/** Usage text for `--help` / `-h`. */
export function formatUsage(): string {
  return [
    'Usage:',
    '  golden:diff dump <dir> [--case <pattern>]',
    '  golden:diff diff <beforeDir> [afterDir] [--case <pattern>] [--json] [--write-changed <dir>]',
    '  golden:diff --help',
    '',
    'Commands:',
    '  dump    Evaluate golden cases and write Scene JSONs plus manifest.json into <dir>',
    '  diff    Compare scenes in <beforeDir> against [afterDir] (or the current working tree)',
    '',
    'Options:',
    '  --case <pattern>       Filter cases by exact or substring match',
    '  --json                 Print structured diff report as JSON (diff only)',
    '  --write-changed <dir>  Write before/ and after/ Scene JSONs for changed cases (diff only)',
    '  -h, --help             Show this help message',
  ].join('\n')
}

/** Parse CLI arguments (excluding node and script path). */
export function parseCliArgs(argv: readonly string[]): CliCommand {
  const normalized = argv[0] === '--' ? argv.slice(1) : argv
  if (normalized.length === 0 || normalized.includes('--help') || normalized.includes('-h')) {
    return { kind: 'help' }
  }

  const [subcommand, ...rest] = normalized
  if (subcommand === 'dump') {
    return parseDumpArgs(rest)
  }
  if (subcommand === 'diff') {
    return parseDiffArgs(rest)
  }

  return { kind: 'error', message: `Unknown command: ${subcommand}` }
}

/** Filter golden cases by exact or substring match on case name. */
export function filterGoldenCases(cases: readonly GoldenCase[], pattern?: string): GoldenCase[] {
  if (!pattern) {
    return [...cases]
  }

  return cases.filter(([name]) => name === pattern || name.includes(pattern))
}

/** Convert a golden case name into a deterministic, filesystem-safe base filename. */
export function safeCaseFileName(name: string): string {
  const sanitized = name
    .replaceAll('/', '__')
    .replaceAll(':', '--')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^\.+/, '')

  return sanitized.length > 0 ? sanitized : 'case'
}

/** Evaluate matching golden cases and write deterministic Scene JSONs + manifest.json. */
export function dumpGoldenScenes(
  outDir: string,
  options: { casePattern?: string; cases?: readonly GoldenCase[] } = {},
): GoldenManifest {
  const selected = filterGoldenCases(options.cases ?? goldenCases, options.casePattern)
  const scenesDir = join(outDir, 'scenes')
  mkdirSync(scenesDir, { recursive: true })

  const manifestCases: Record<string, ManifestEntry> = {}
  const usedFiles = new Set<string>()

  for (const [name, yaml, boundary] of selected) {
    const scene = sceneOf(yaml, boundary)
    const summary = sceneSummary(scene)
    const fileName = uniqueFileName(safeCaseFileName(name), usedFiles)
    const relFile = `scenes/${fileName}.json`

    writeFileSync(join(outDir, relFile), `${JSON.stringify(scene, null, 2)}\n`, 'utf8')
    manifestCases[name] = {
      file: relFile,
      hash: summary.hash,
      nodes: summary.nodes,
      groups: summary.groups,
      wires: summary.wires,
      bounds: summary.bounds,
    }
  }

  const manifest: GoldenManifest = { version: 1, cases: manifestCases }
  writeFileSync(join(outDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')

  return manifest
}

/** Load dumped golden scenes from a directory via its manifest.json. */
export function loadGoldenDump(
  dir: string,
  options: { casePattern?: string } = {},
): Map<string, LoadedGoldenCase> {
  const manifestPath = join(dir, 'manifest.json')
  const rawManifest: unknown = JSON.parse(readFileSync(manifestPath, 'utf8'))
  if (!isGoldenManifest(rawManifest)) {
    throw new Error(`Invalid manifest format in ${manifestPath}`)
  }

  const loaded = new Map<string, LoadedGoldenCase>()
  const names = Object.keys(rawManifest.cases).sort()

  for (const name of names) {
    if (
      options.casePattern &&
      name !== options.casePattern &&
      !name.includes(options.casePattern)
    ) {
      continue
    }
    const entry = rawManifest.cases[name]
    if (!entry) {
      continue
    }
    const scene = JSON.parse(readFileSync(join(dir, entry.file), 'utf8')) as Scene
    loaded.set(name, { name, hash: entry.hash, scene })
  }

  return loaded
}

/** Evaluate matching golden cases in memory for the current working tree. */
export function computeCurrentGoldenCases(
  options: { casePattern?: string; cases?: readonly GoldenCase[] } = {},
): Map<string, LoadedGoldenCase> {
  const selected = filterGoldenCases(options.cases ?? goldenCases, options.casePattern)
  const loaded = new Map<string, LoadedGoldenCase>()

  for (const [name, yaml, boundary] of selected) {
    const scene = sceneOf(yaml, boundary)
    const summary = sceneSummary(scene)
    loaded.set(name, { name, hash: summary.hash, scene })
  }

  return loaded
}

/** Compare two maps of golden cases by exact hash and compute structured diffs for changed cases. */
export function diffGoldenSets(
  before: ReadonlyMap<string, LoadedGoldenCase>,
  after: ReadonlyMap<string, LoadedGoldenCase>,
): GoldenDiffReport {
  const added: string[] = []
  const removed: string[] = []
  const changed: ChangedCaseDiff[] = []
  let unchanged = 0

  const allNames = [...new Set([...before.keys(), ...after.keys()])].sort()

  for (const name of allNames) {
    const beforeCase = before.get(name)
    const afterCase = after.get(name)

    if (!beforeCase && afterCase) {
      added.push(name)
      continue
    }
    if (beforeCase && !afterCase) {
      removed.push(name)
      continue
    }
    if (!beforeCase || !afterCase) {
      continue
    }

    if (beforeCase.hash === afterCase.hash) {
      unchanged += 1
      continue
    }

    changed.push({
      name,
      beforeHash: beforeCase.hash,
      afterHash: afterCase.hash,
      diff: diffScenes(beforeCase.scene, afterCase.scene),
    })
  }

  return {
    totalBefore: before.size,
    totalAfter: after.size,
    unchanged,
    added,
    removed,
    changed,
  }
}

/** Write before/ and after/ Scene JSONs for changed cases only. */
export function writeChangedScenes(
  outDir: string,
  report: GoldenDiffReport,
  before: ReadonlyMap<string, LoadedGoldenCase>,
  after: ReadonlyMap<string, LoadedGoldenCase>,
): void {
  if (report.changed.length === 0) {
    return
  }

  const beforeDir = join(outDir, 'before')
  const afterDir = join(outDir, 'after')
  mkdirSync(beforeDir, { recursive: true })
  mkdirSync(afterDir, { recursive: true })

  const usedFiles = new Set<string>()
  for (const entry of report.changed) {
    const beforeCase = before.get(entry.name)
    const afterCase = after.get(entry.name)
    if (!beforeCase || !afterCase) {
      continue
    }

    const fileName = `${uniqueFileName(safeCaseFileName(entry.name), usedFiles)}.json`
    writeFileSync(
      join(beforeDir, fileName),
      `${JSON.stringify(beforeCase.scene, null, 2)}\n`,
      'utf8',
    )
    writeFileSync(join(afterDir, fileName), `${JSON.stringify(afterCase.scene, null, 2)}\n`, 'utf8')
  }
}

/** Compute a structured diff between two scenes. */
export function diffScenes(before: Scene, after: Scene): SceneDiff {
  let maxCoordDelta = 0
  const track = (delta: number) => {
    if (delta > maxCoordDelta) {
      maxCoordDelta = delta
    }
  }

  const rawBounds = boxDelta(before.bounds, after.bounds)
  const bounds = isBoxDeltaZero(rawBounds) ? null : rawBounds
  if (bounds) {
    track(maxBoxDelta(bounds))
  }

  const nodes = diffNodes(before.nodes, after.nodes, track)
  const groups = diffGroups(before.groups, after.groups, track)
  const wires = diffWires(before.wires, after.wires, track)
  const ports = diffPorts(before.ports ?? [], after.ports ?? [], track)
  const captions = diffCaptions(before.captions ?? [], after.captions ?? [], track)
  const hulls = diffHulls(before.hulls ?? [], after.hulls ?? [], track)
  const inner = diffInner(before.inner ?? [], after.inner ?? [])
  const issues = diffIssues(before.issues ?? [], after.issues ?? [])

  return {
    bounds,
    nodes,
    groups,
    wires,
    ports,
    captions,
    hulls,
    inner,
    issues,
    maxCoordDelta,
  }
}

/** Format a GoldenDiffReport as concise, human-readable text. */
export function formatDiffReport(report: GoldenDiffReport): string {
  if (report.added.length === 0 && report.removed.length === 0 && report.changed.length === 0) {
    return `No differences across ${report.unchanged} case(s).`
  }

  const lines: string[] = [
    `Golden scene diff: ${report.changed.length} changed, ${report.added.length} added, ${report.removed.length} removed, ${report.unchanged} unchanged`,
  ]

  if (report.added.length > 0) {
    lines.push('', `Added (${report.added.length}):`)
    for (const name of report.added) {
      lines.push(`  + ${name}`)
    }
  }

  if (report.removed.length > 0) {
    lines.push('', `Removed (${report.removed.length}):`)
    for (const name of report.removed) {
      lines.push(`  - ${name}`)
    }
  }

  for (const item of report.changed) {
    lines.push(
      '',
      `~ ${item.name} (${item.beforeHash} -> ${item.afterHash}, maxCoordDelta=${formatMagnitude(item.diff.maxCoordDelta)})`,
    )
    appendSceneDiffLines(lines, item.diff)
  }

  return lines.join('\n')
}

/** Execute the CLI command and return the process exit code (0 = ok/no diff, 1 = diff, 2 = error). */
export function runCli(
  argv: readonly string[],
  io: {
    stdout?: (text: string) => void
    stderr?: (text: string) => void
    cases?: readonly GoldenCase[]
  } = {},
): number {
  const writeOut = io.stdout ?? ((text: string) => process.stdout.write(text))
  const writeErr = io.stderr ?? ((text: string) => process.stderr.write(text))
  const command = parseCliArgs(argv)

  if (command.kind === 'help') {
    writeOut(`${formatUsage()}\n`)
    return 0
  }

  if (command.kind === 'error') {
    writeErr(`Error: ${command.message}\n\n${formatUsage()}\n`)
    return 2
  }

  try {
    if (command.kind === 'dump') {
      const manifest = dumpGoldenScenes(command.dir, {
        ...(command.casePattern ? { casePattern: command.casePattern } : {}),
        ...(io.cases ? { cases: io.cases } : {}),
      })
      const count = Object.keys(manifest.cases).length
      writeOut(
        `Dumped ${count} case(s) to ${command.dir} (${join(command.dir, 'manifest.json')})\n`,
      )
      return 0
    }

    const before = loadGoldenDump(command.beforeDir, {
      ...(command.casePattern ? { casePattern: command.casePattern } : {}),
    })
    const after = command.afterDir
      ? loadGoldenDump(command.afterDir, {
          ...(command.casePattern ? { casePattern: command.casePattern } : {}),
        })
      : computeCurrentGoldenCases({
          ...(command.casePattern ? { casePattern: command.casePattern } : {}),
          ...(io.cases ? { cases: io.cases } : {}),
        })

    const report = diffGoldenSets(before, after)

    if (command.writeChangedDir) {
      writeChangedScenes(command.writeChangedDir, report, before, after)
    }

    if (command.json) {
      writeOut(`${JSON.stringify(report, null, 2)}\n`)
    } else {
      writeOut(`${formatDiffReport(report)}\n`)
    }

    const hasDiff =
      report.added.length > 0 || report.removed.length > 0 || report.changed.length > 0
    return hasDiff ? 1 : 0
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    writeErr(`Error: ${message}\n`)
    return 2
  }
}

function parseDumpArgs(args: readonly string[]): CliCommand {
  let dir: string | undefined
  let casePattern: string | undefined
  let expectingCase = false

  for (const arg of args) {
    if (expectingCase) {
      if (arg.startsWith('-')) {
        return { kind: 'error', message: 'Missing value for --case' }
      }
      casePattern = arg
      expectingCase = false
      continue
    }
    if (arg === '--case') {
      expectingCase = true
      continue
    }
    if (arg.startsWith('--case=')) {
      const value = arg.slice('--case='.length)
      if (!value) {
        return { kind: 'error', message: 'Missing value for --case' }
      }
      casePattern = value
      continue
    }
    if (arg.startsWith('-')) {
      return { kind: 'error', message: `Unknown option for dump: ${arg}` }
    }
    if (!dir) {
      dir = arg
      continue
    }
    return { kind: 'error', message: `Unexpected argument for dump: ${arg}` }
  }

  if (expectingCase) {
    return { kind: 'error', message: 'Missing value for --case' }
  }
  if (!dir) {
    return { kind: 'error', message: 'Missing required <dir> argument for dump' }
  }

  return { kind: 'dump', dir, ...(casePattern ? { casePattern } : {}) }
}

function parseDiffArgs(args: readonly string[]): CliCommand {
  let beforeDir: string | undefined
  let afterDir: string | undefined
  let casePattern: string | undefined
  let writeChangedDir: string | undefined
  let json = false
  let pendingFlag: 'case' | 'write-changed' | null = null

  for (const arg of args) {
    if (pendingFlag !== null) {
      if (arg.startsWith('-')) {
        return { kind: 'error', message: `Missing value for --${pendingFlag}` }
      }
      if (pendingFlag === 'case') {
        casePattern = arg
      } else {
        writeChangedDir = arg
      }
      pendingFlag = null
      continue
    }
    if (arg === '--json') {
      json = true
      continue
    }
    if (arg === '--case') {
      pendingFlag = 'case'
      continue
    }
    if (arg.startsWith('--case=')) {
      const value = arg.slice('--case='.length)
      if (!value) {
        return { kind: 'error', message: 'Missing value for --case' }
      }
      casePattern = value
      continue
    }
    if (arg === '--write-changed') {
      pendingFlag = 'write-changed'
      continue
    }
    if (arg.startsWith('--write-changed=')) {
      const value = arg.slice('--write-changed='.length)
      if (!value) {
        return { kind: 'error', message: 'Missing value for --write-changed' }
      }
      writeChangedDir = value
      continue
    }
    if (arg.startsWith('-')) {
      return { kind: 'error', message: `Unknown option for diff: ${arg}` }
    }
    if (!beforeDir) {
      beforeDir = arg
      continue
    }
    if (!afterDir) {
      afterDir = arg
      continue
    }
    return { kind: 'error', message: `Unexpected argument for diff: ${arg}` }
  }

  if (pendingFlag !== null) {
    return { kind: 'error', message: `Missing value for --${pendingFlag}` }
  }
  if (!beforeDir) {
    return { kind: 'error', message: 'Missing required <beforeDir> argument for diff' }
  }

  return {
    kind: 'diff',
    beforeDir,
    ...(afterDir ? { afterDir } : {}),
    ...(casePattern ? { casePattern } : {}),
    json,
    ...(writeChangedDir ? { writeChangedDir } : {}),
  }
}

function isGoldenManifest(value: unknown): value is GoldenManifest {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const record = value as Record<string, unknown>
  return typeof record.cases === 'object' && record.cases !== null
}

function uniqueFileName(base: string, used: Set<string>): string {
  if (!used.has(base)) {
    used.add(base)
    return base
  }
  let index = 2
  while (used.has(`${base}__${index}`)) {
    index += 1
  }
  const candidate = `${base}__${index}`
  used.add(candidate)
  return candidate
}

function keyedMap<T>(items: readonly T[], baseKey: (item: T) => string): Map<string, T> {
  const result = new Map<string, T>()
  const counts = new Map<string, number>()

  for (const item of items) {
    const base = baseKey(item)
    const count = (counts.get(base) ?? 0) + 1
    counts.set(base, count)
    const key = count === 1 ? base : `${base}#${count}`
    result.set(key, item)
  }

  return result
}

function linkKey(link: Link): string {
  if (link.id) {
    return link.id
  }
  return `${link.from.node}:${link.from.port}->${link.to.node}:${link.to.port}`
}

function boxDelta(a: Box, b: Box): BoxDelta {
  return {
    dx: b.x - a.x,
    dy: b.y - a.y,
    dw: b.width - a.width,
    dh: b.height - a.height,
  }
}

function isBoxDeltaZero(delta: BoxDelta): boolean {
  return delta.dx === 0 && delta.dy === 0 && delta.dw === 0 && delta.dh === 0
}

function maxBoxDelta(delta: BoxDelta): number {
  return Math.max(Math.abs(delta.dx), Math.abs(delta.dy), Math.abs(delta.dw), Math.abs(delta.dh))
}

function pointDelta(a: Point, b: Point): PointDelta {
  return { dx: b.x - a.x, dy: b.y - a.y }
}

function isPointDeltaZero(delta: PointDelta): boolean {
  return delta.dx === 0 && delta.dy === 0
}

function maxPointDelta(delta: PointDelta): number {
  return Math.max(Math.abs(delta.dx), Math.abs(delta.dy))
}

function diffNodes(
  before: Scene['nodes'],
  after: Scene['nodes'],
  track: (delta: number) => void,
): CollectionDiff<NodeChange> {
  const beforeMap = keyedMap(before, (n) => n.node.id)
  const afterMap = keyedMap(after, (n) => n.node.id)
  const added: string[] = []
  const removed: string[] = []
  const changed: NodeChange[] = []

  const keys = [...new Set([...beforeMap.keys(), ...afterMap.keys()])].sort()
  for (const id of keys) {
    const b = beforeMap.get(id)
    const a = afterMap.get(id)
    if (!b && a) {
      added.push(id)
      continue
    }
    if (b && !a) {
      removed.push(id)
      continue
    }
    if (!b || !a) {
      continue
    }

    const delta = boxDelta(b.box, a.box)
    const boxChanged = !isBoxDeltaZero(delta)
    if (boxChanged) {
      track(maxBoxDelta(delta))
    }

    const headerChanged = b.header !== a.header
    if (headerChanged && b.header !== undefined && a.header !== undefined) {
      track(Math.abs(a.header - b.header))
    }

    const metadataChanged = JSON.stringify(b.node) !== JSON.stringify(a.node)
    if (boxChanged || headerChanged || metadataChanged) {
      changed.push({
        id,
        ...(boxChanged ? { box: delta } : {}),
        ...(headerChanged ? { header: { before: b.header, after: a.header } } : {}),
        ...(metadataChanged ? { metadataChanged: true } : {}),
      })
    }
  }

  return { added, removed, changed }
}

function diffGroups(
  before: Scene['groups'],
  after: Scene['groups'],
  track: (delta: number) => void,
): CollectionDiff<GroupChange> {
  const beforeMap = keyedMap(before, (g) => g.group.id)
  const afterMap = keyedMap(after, (g) => g.group.id)
  const added: string[] = []
  const removed: string[] = []
  const changed: GroupChange[] = []

  const keys = [...new Set([...beforeMap.keys(), ...afterMap.keys()])].sort()
  for (const id of keys) {
    const b = beforeMap.get(id)
    const a = afterMap.get(id)
    if (!b && a) {
      added.push(id)
      continue
    }
    if (b && !a) {
      removed.push(id)
      continue
    }
    if (!b || !a) {
      continue
    }

    const delta = boxDelta(b.box, a.box)
    const boxChanged = !isBoxDeltaZero(delta)
    if (boxChanged) {
      track(maxBoxDelta(delta))
    }

    const depthChanged = b.depth !== a.depth
    const metadataChanged = JSON.stringify(b.group) !== JSON.stringify(a.group)
    if (boxChanged || depthChanged || metadataChanged) {
      changed.push({
        id,
        ...(boxChanged ? { box: delta } : {}),
        ...(depthChanged ? { depth: { before: b.depth, after: a.depth } } : {}),
        ...(metadataChanged ? { metadataChanged: true } : {}),
      })
    }
  }

  return { added, removed, changed }
}

function diffWires(
  before: Scene['wires'],
  after: Scene['wires'],
  track: (delta: number) => void,
): CollectionDiff<WireChange> {
  const beforeMap = keyedMap(before, (w) => linkKey(w.link))
  const afterMap = keyedMap(after, (w) => linkKey(w.link))
  const added: string[] = []
  const removed: string[] = []
  const changed: WireChange[] = []

  const keys = [...new Set([...beforeMap.keys(), ...afterMap.keys()])].sort()
  for (const key of keys) {
    const b = beforeMap.get(key)
    const a = afterMap.get(key)
    if (!b && a) {
      added.push(key)
      continue
    }
    if (b && !a) {
      removed.push(key)
      continue
    }
    if (!b || !a) {
      continue
    }

    const pointsDiff = diffPoints(b.points, a.points)
    if (pointsDiff) {
      track(pointsDiff.maxDelta)
    }

    const radiiDiff = diffNumbers(b.radii, a.radii)
    if (radiiDiff) {
      track(radiiDiff.maxDelta)
    }

    const strokeChanged = b.stroke !== a.stroke
    if (strokeChanged) {
      track(Math.abs(a.stroke - b.stroke))
    }

    const lblDelta = pointDelta(b.label, a.label)
    const labelChanged = !isPointDeltaZero(lblDelta)
    if (labelChanged) {
      track(maxPointDelta(lblDelta))
    }

    const linkChanged = JSON.stringify(b.link) !== JSON.stringify(a.link)

    if (pointsDiff || radiiDiff || strokeChanged || labelChanged || linkChanged) {
      changed.push({
        key,
        ...(pointsDiff ? { points: pointsDiff } : {}),
        ...(radiiDiff ? { radiiChanged: true, radiiMaxDelta: radiiDiff.maxDelta } : {}),
        ...(strokeChanged ? { stroke: { before: b.stroke, after: a.stroke } } : {}),
        ...(labelChanged ? { label: lblDelta } : {}),
        ...(linkChanged ? { linkChanged: true } : {}),
      })
    }
  }

  return { added, removed, changed }
}

function diffPorts(
  before: NonNullable<Scene['ports']>,
  after: NonNullable<Scene['ports']>,
  track: (delta: number) => void,
): CollectionDiff<PortChange> {
  const beforeMap = keyedMap(before, (p) => `${p.nodeId}:${p.id}`)
  const afterMap = keyedMap(after, (p) => `${p.nodeId}:${p.id}`)
  const added: string[] = []
  const removed: string[] = []
  const changed: PortChange[] = []

  const keys = [...new Set([...beforeMap.keys(), ...afterMap.keys()])].sort()
  for (const key of keys) {
    const b = beforeMap.get(key)
    const a = afterMap.get(key)
    if (!b && a) {
      added.push(key)
      continue
    }
    if (b && !a) {
      removed.push(key)
      continue
    }
    if (!b || !a) {
      continue
    }

    const atDelta = pointDelta(b.at, a.at)
    const atChanged = !isPointDeltaZero(atDelta)
    if (atChanged) {
      track(maxPointDelta(atDelta))
    }

    const sideChanged = b.side !== a.side
    const rowChanged = b.row !== a.row
    const metadataChanged = b.name !== a.name || b.label !== a.label

    if (atChanged || sideChanged || rowChanged || metadataChanged) {
      changed.push({
        key,
        ...(atChanged ? { at: atDelta } : {}),
        ...(sideChanged ? { side: { before: b.side, after: a.side } } : {}),
        ...(rowChanged ? { row: { before: b.row, after: a.row } } : {}),
        ...(metadataChanged ? { metadataChanged: true } : {}),
      })
    }
  }

  return { added, removed, changed }
}

function diffCaptions(
  before: NonNullable<Scene['captions']>,
  after: NonNullable<Scene['captions']>,
  track: (delta: number) => void,
): CollectionDiff<CaptionChange> {
  const beforeMap = keyedMap(before, (c) => `${c.nodeId}:${c.side}`)
  const afterMap = keyedMap(after, (c) => `${c.nodeId}:${c.side}`)
  const added: string[] = []
  const removed: string[] = []
  const changed: CaptionChange[] = []

  const keys = [...new Set([...beforeMap.keys(), ...afterMap.keys()])].sort()
  for (const key of keys) {
    const b = beforeMap.get(key)
    const a = afterMap.get(key)
    if (!b && a) {
      added.push(key)
      continue
    }
    if (b && !a) {
      removed.push(key)
      continue
    }
    if (!b || !a) {
      continue
    }

    const atDelta = pointDelta(b.at, a.at)
    const atChanged = !isPointDeltaZero(atDelta)
    if (atChanged) {
      track(maxPointDelta(atDelta))
    }

    const textChanged = b.text !== a.text
    if (atChanged || textChanged) {
      changed.push({
        key,
        ...(atChanged ? { at: atDelta } : {}),
        ...(textChanged ? { text: { before: b.text, after: a.text } } : {}),
      })
    }
  }

  return { added, removed, changed }
}

function diffHulls(
  before: NonNullable<Scene['hulls']>,
  after: NonNullable<Scene['hulls']>,
  track: (delta: number) => void,
): CollectionDiff<HullChange> {
  const beforeMap = keyedMap(before, (h) => `${h.kind ?? 'hull'}:${h.members.join(',')}`)
  const afterMap = keyedMap(after, (h) => `${h.kind ?? 'hull'}:${h.members.join(',')}`)
  const added: string[] = []
  const removed: string[] = []
  const changed: HullChange[] = []

  const keys = [...new Set([...beforeMap.keys(), ...afterMap.keys()])].sort()
  for (const key of keys) {
    const b = beforeMap.get(key)
    const a = afterMap.get(key)
    if (!b && a) {
      added.push(key)
      continue
    }
    if (b && !a) {
      removed.push(key)
      continue
    }
    if (!b || !a) {
      continue
    }

    let delta: BoxDelta | undefined
    let boxPresenceChanged = false
    if (b.box && a.box) {
      const candidate = boxDelta(b.box, a.box)
      if (!isBoxDeltaZero(candidate)) {
        delta = candidate
        track(maxBoxDelta(candidate))
      }
    } else if (Boolean(b.box) !== Boolean(a.box)) {
      boxPresenceChanged = true
    }

    const boxesDiff = diffBoxes(b.boxes, a.boxes)
    if (boxesDiff) {
      track(boxesDiff.maxDelta)
    }

    const seamsDiff = diffNumbers(b.seams, a.seams)
    if (seamsDiff) {
      track(seamsDiff.maxDelta)
    }

    if (delta || boxPresenceChanged || boxesDiff || seamsDiff) {
      changed.push({
        key,
        ...(delta ? { box: delta } : {}),
        ...(boxPresenceChanged ? { boxPresenceChanged: true } : {}),
        ...(boxesDiff ? { boxesChanged: boxesDiff } : {}),
        ...(seamsDiff ? { seamsChanged: seamsDiff } : {}),
      })
    }
  }

  return { added, removed, changed }
}

function diffInner(
  before: NonNullable<Scene['inner']>,
  after: NonNullable<Scene['inner']>,
): CollectionDiff<string> {
  const beforeMap = keyedMap(before, (item) => `${item.host}:${linkKey(item.link)}`)
  const afterMap = keyedMap(after, (item) => `${item.host}:${linkKey(item.link)}`)
  const added: string[] = []
  const removed: string[] = []
  const changed: string[] = []

  const keys = [...new Set([...beforeMap.keys(), ...afterMap.keys()])].sort()
  for (const key of keys) {
    const b = beforeMap.get(key)
    const a = afterMap.get(key)
    if (!b && a) {
      added.push(key)
      continue
    }
    if (b && !a) {
      removed.push(key)
      continue
    }
    if (b && a && JSON.stringify(b) !== JSON.stringify(a)) {
      changed.push(key)
    }
  }

  return { added, removed, changed }
}

function issueKey(issue: DrawingIssue): string {
  if (issue.code === 'unknown-boundary') {
    return `${issue.code}:${issue.id}`
  }
  return `${issue.code}:${linkKey(issue.link)}`
}

function diffIssues(
  before: NonNullable<Scene['issues']>,
  after: NonNullable<Scene['issues']>,
): CollectionDiff<string> {
  const beforeMap = keyedMap(before, issueKey)
  const afterMap = keyedMap(after, issueKey)
  const added: string[] = []
  const removed: string[] = []
  const changed: string[] = []

  const keys = [...new Set([...beforeMap.keys(), ...afterMap.keys()])].sort()
  for (const key of keys) {
    const b = beforeMap.get(key)
    const a = afterMap.get(key)
    if (!b && a) {
      added.push(key)
      continue
    }
    if (b && !a) {
      removed.push(key)
      continue
    }
    if (b && a && JSON.stringify(b) !== JSON.stringify(a)) {
      changed.push(key)
    }
  }

  return { added, removed, changed }
}

function diffPoints(
  before: readonly Point[],
  after: readonly Point[],
): { beforeCount: number; afterCount: number; maxDelta: number } | null {
  const common = Math.min(before.length, after.length)
  let maxDelta = 0
  let anyChanged = before.length !== after.length

  for (const [i, bp] of before.slice(0, common).entries()) {
    const ap = after[i]
    if (!ap) {
      continue
    }
    const delta = maxPointDelta(pointDelta(bp, ap))
    if (delta > 0) {
      anyChanged = true
    }
    if (delta > maxDelta) {
      maxDelta = delta
    }
  }

  if (!anyChanged) {
    return null
  }
  return { beforeCount: before.length, afterCount: after.length, maxDelta }
}

function diffNumbers(
  before: readonly number[],
  after: readonly number[],
): { beforeCount: number; afterCount: number; maxDelta: number } | null {
  const common = Math.min(before.length, after.length)
  let maxDelta = 0
  let anyChanged = before.length !== after.length

  for (const [i, bv] of before.slice(0, common).entries()) {
    const av = after[i]
    if (av === undefined) {
      continue
    }
    const delta = Math.abs(av - bv)
    if (delta > 0) {
      anyChanged = true
    }
    if (delta > maxDelta) {
      maxDelta = delta
    }
  }

  if (!anyChanged) {
    return null
  }
  return { beforeCount: before.length, afterCount: after.length, maxDelta }
}

function diffBoxes(
  before: readonly Box[],
  after: readonly Box[],
): { beforeCount: number; afterCount: number; maxDelta: number } | null {
  const common = Math.min(before.length, after.length)
  let maxDelta = 0
  let anyChanged = before.length !== after.length

  for (const [i, bb] of before.slice(0, common).entries()) {
    const ab = after[i]
    if (!ab) {
      continue
    }
    const delta = maxBoxDelta(boxDelta(bb, ab))
    if (delta > 0) {
      anyChanged = true
    }
    if (delta > maxDelta) {
      maxDelta = delta
    }
  }

  if (!anyChanged) {
    return null
  }
  return { beforeCount: before.length, afterCount: after.length, maxDelta }
}

function appendSceneDiffLines(lines: string[], diff: SceneDiff): void {
  if (diff.bounds) {
    lines.push(`  bounds: ${formatBoxDelta(diff.bounds)}`)
  }

  appendCollectionLines(lines, 'nodes', diff.nodes, (n) => {
    const parts: string[] = []
    if (n.box) {
      parts.push(formatBoxDelta(n.box))
    }
    if (n.header) {
      parts.push(`header ${String(n.header.before)}->${String(n.header.after)}`)
    }
    if (n.metadataChanged) {
      parts.push('metadata')
    }
    return `${n.id}: ${parts.join(', ')}`
  })

  appendCollectionLines(lines, 'groups', diff.groups, (g) => {
    const parts: string[] = []
    if (g.box) {
      parts.push(formatBoxDelta(g.box))
    }
    if (g.depth) {
      parts.push(`depth ${g.depth.before}->${g.depth.after}`)
    }
    if (g.metadataChanged) {
      parts.push('metadata')
    }
    return `${g.id}: ${parts.join(', ')}`
  })

  appendCollectionLines(lines, 'wires', diff.wires, (w) => {
    const parts: string[] = []
    if (w.points) {
      parts.push(
        `pts ${w.points.beforeCount}->${w.points.afterCount} (maxDelta=${formatMagnitude(w.points.maxDelta)})`,
      )
    }
    if (w.radiiChanged) {
      parts.push(`radii (maxDelta=${formatMagnitude(w.radiiMaxDelta ?? 0)})`)
    }
    if (w.stroke) {
      parts.push(`stroke ${w.stroke.before}->${w.stroke.after}`)
    }
    if (w.label) {
      parts.push(`label ${formatPointDelta(w.label)}`)
    }
    if (w.linkChanged) {
      parts.push('link')
    }
    return `${w.key}: ${parts.join(', ')}`
  })

  appendCollectionLines(lines, 'ports', diff.ports, (p) => {
    const parts: string[] = []
    if (p.at) {
      parts.push(formatPointDelta(p.at))
    }
    if (p.side) {
      parts.push(`side ${p.side.before}->${p.side.after}`)
    }
    if (p.row) {
      parts.push(`row ${String(p.row.before)}->${String(p.row.after)}`)
    }
    if (p.metadataChanged) {
      parts.push('metadata')
    }
    return `${p.key}: ${parts.join(', ')}`
  })

  appendCollectionLines(lines, 'captions', diff.captions, (c) => {
    const parts: string[] = []
    if (c.at) {
      parts.push(formatPointDelta(c.at))
    }
    if (c.text) {
      parts.push(`text "${c.text.before}"->"${c.text.after}"`)
    }
    return `${c.key}: ${parts.join(', ')}`
  })

  appendCollectionLines(lines, 'hulls', diff.hulls, (h) => {
    const parts: string[] = []
    if (h.box) {
      parts.push(formatBoxDelta(h.box))
    }
    if (h.boxPresenceChanged) {
      parts.push('box presence')
    }
    if (h.boxesChanged) {
      parts.push(
        `boxes ${h.boxesChanged.beforeCount}->${h.boxesChanged.afterCount} (maxDelta=${formatMagnitude(h.boxesChanged.maxDelta)})`,
      )
    }
    if (h.seamsChanged) {
      parts.push(
        `seams ${h.seamsChanged.beforeCount}->${h.seamsChanged.afterCount} (maxDelta=${formatMagnitude(h.seamsChanged.maxDelta)})`,
      )
    }
    return `${h.key}: ${parts.join(', ')}`
  })

  appendCollectionLines(lines, 'inner', diff.inner, (key) => key)
  appendCollectionLines(lines, 'issues', diff.issues, (key) => key)
}

function appendCollectionLines<T>(
  lines: string[],
  label: string,
  diff: CollectionDiff<T>,
  formatChanged: (item: T) => string,
): void {
  if (diff.added.length === 0 && diff.removed.length === 0 && diff.changed.length === 0) {
    return
  }

  const summary: string[] = []
  if (diff.added.length > 0) {
    summary.push(`+${diff.added.length}`)
  }
  if (diff.removed.length > 0) {
    summary.push(`-${diff.removed.length}`)
  }
  if (diff.changed.length > 0) {
    summary.push(`~${diff.changed.length}`)
  }
  lines.push(`  ${label}: ${summary.join(' ')}`)

  for (const id of diff.added.slice(0, MAX_LIST_ITEMS)) {
    lines.push(`    + ${id}`)
  }
  if (diff.added.length > MAX_LIST_ITEMS) {
    lines.push(`    ... and ${diff.added.length - MAX_LIST_ITEMS} more added`)
  }

  for (const id of diff.removed.slice(0, MAX_LIST_ITEMS)) {
    lines.push(`    - ${id}`)
  }
  if (diff.removed.length > MAX_LIST_ITEMS) {
    lines.push(`    ... and ${diff.removed.length - MAX_LIST_ITEMS} more removed`)
  }

  for (const item of diff.changed.slice(0, MAX_LIST_ITEMS)) {
    lines.push(`    ~ ${formatChanged(item)}`)
  }
  if (diff.changed.length > MAX_LIST_ITEMS) {
    lines.push(`    ... and ${diff.changed.length - MAX_LIST_ITEMS} more changed`)
  }
}

function formatMagnitude(n: number): string {
  if (n === 0) {
    return '0'
  }
  const abs = Math.abs(n)
  if (abs < 1e-4) {
    return abs.toExponential(2)
  }
  return String(Number(abs.toFixed(4)))
}

function formatSigned(n: number): string {
  if (n === 0) {
    return '0'
  }
  const sign = n > 0 ? '+' : '-'
  return `${sign}${formatMagnitude(n)}`
}

function formatBoxDelta(d: BoxDelta): string {
  const parts: string[] = []
  if (d.dx !== 0) {
    parts.push(`dx=${formatSigned(d.dx)}`)
  }
  if (d.dy !== 0) {
    parts.push(`dy=${formatSigned(d.dy)}`)
  }
  if (d.dw !== 0) {
    parts.push(`dw=${formatSigned(d.dw)}`)
  }
  if (d.dh !== 0) {
    parts.push(`dh=${formatSigned(d.dh)}`)
  }
  return parts.length > 0 ? parts.join(' ') : 'dx=0 dy=0 dw=0 dh=0'
}

function formatPointDelta(d: PointDelta): string {
  const parts: string[] = []
  if (d.dx !== 0) {
    parts.push(`dx=${formatSigned(d.dx)}`)
  }
  if (d.dy !== 0) {
    parts.push(`dy=${formatSigned(d.dy)}`)
  }
  return parts.length > 0 ? parts.join(' ') : 'dx=0 dy=0'
}
