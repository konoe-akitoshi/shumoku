import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadConfig } from './config.js'

describe('loadConfig', () => {
  let dir: string
  const write = (text: string) => {
    const file = join(dir, 'config.yaml')
    writeFileSync(file, text)
    return file
  }

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'shumoku-config-'))
    for (const name of ['PORT', 'HOST', 'DATA_DIR', 'POLL_INTERVAL']) vi.stubEnv(name, undefined)
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    rmSync(dir, { recursive: true, force: true })
  })

  it('reads the server settings, with merge keys', () => {
    const config = loadConfig(
      write('defaults: &defaults\n  port: 9090\nserver:\n  <<: *defaults\n  host: 127.0.0.1\n'),
    )
    expect(config.server.port).toBe(9090)
    expect(config.server.host).toBe('127.0.0.1')
  })

  it('reads a file of comments only as no settings', () => {
    expect(loadConfig(write('# nothing set yet\n')).server.port).toBe(8080)
  })

  it('refuses a file of more than one document', () => {
    expect(() => loadConfig(write('server: { port: 1 }\n---\nserver: { port: 2 }\n'))).toThrow(
      /more than one/,
    )
  })
})
