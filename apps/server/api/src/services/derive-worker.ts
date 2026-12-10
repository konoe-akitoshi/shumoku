// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Derivation worker — runs the CPU-heavy half of a topology parse
 * (resolve → display filter → drawing, see `derive.ts`) in a worker thread so
 * the serving event loop stays responsive. A large drawing can take minutes;
 * on the main thread that froze every API request (the "Loading topology..."
 * hang after a big Sync).
 *
 * Pure compute: all inputs arrive via postMessage (no DB access here), the
 * result goes back the same way.
 *
 * Protocol (worker → host):
 *   { type: 'progress', stage: 'resolve' | 'layout' }
 *   { type: 'result', model, scene, observation, entities }
 *   { type: 'error', message }
 */

import { parentPort } from 'node:worker_threads'
import { type DeriveRequest, derive } from './derive.js'

export type { DeriveRequest }

const port = parentPort
if (!port) throw new Error('derive-worker must run in a worker thread')

port.on('message', (data: unknown) => {
  const req = data as DeriveRequest
  try {
    const result = derive(req, (stage) => port.postMessage({ type: 'progress', stage }))
    port.postMessage({ type: 'result', ...result })
  } catch (err) {
    port.postMessage({
      type: 'error',
      message: err instanceof Error ? err.message : String(err),
    })
  }
})
