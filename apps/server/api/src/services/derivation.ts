// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Derivation queue — one background bake (resolve + layout, in a Worker) per
 * topology. The serving layer (`getParsed`) never computes in-request anymore:
 * it serves the last-good artifact (possibly stale) and kicks a bake here;
 * when the bake lands, the artifact + RAM cache are refreshed and viewers
 * pick it up (share SSE watches the served revision; the app polls while
 * `stale`).
 *
 * Module-level state on purpose: TopologyService is instantiated ad hoc in
 * several places, but there must never be two Workers baking the same
 * topology.
 */

import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { Worker } from 'node:worker_threads'
import type { DeriveRequest, DeriveResult } from './derive.js'

/** Hard ceiling — a runaway layout must not pin a core forever. */
const DERIVE_TIMEOUT_MS = 30 * 60_000

/**
 * Worker entry path. In the bundled production image the worker ships as a
 * sibling bundle of the server entry (`/app/derive-worker.js`, see
 * build-bundles.js + Dockerfile); in dev we run the TS source directly.
 */
function deriveWorkerUrl(): URL {
  const bundled = new URL('./derive-worker.js', import.meta.url)
  try {
    if (existsSync(fileURLToPath(bundled))) return bundled
  } catch {
    // non-file URL (unlikely) — fall through to the TS source
  }
  return new URL('./derive-worker.ts', import.meta.url)
}

/**
 * Starts the bake worker. The TS source needs tsx: a worker does not inherit the transform of
 * the test runner that started it.
 */
function startDeriveWorker(): Worker {
  const url = deriveWorkerUrl()
  if (!url.pathname.endsWith('.ts')) return new Worker(url)
  return new Worker(url, {
    execArgv: [...process.execArgv, '--import', import.meta.resolve('tsx')],
  })
}

export type DeriveStage = 'resolve' | 'layout'

/** What a bake reads its inputs from and hands its result to: the topology service. */
export interface DerivationHost {
  collectDeriveInputs(topologyId: string): DeriveRequest | null
  compositionRevisionOf(topologyId: string): number
  completeDerivation(topologyId: string, builtRevision: number, result: DeriveResult): void
  recordDeriveError(topologyId: string, builtRevision: number, message: string): void
}

interface DeriveJob {
  promise: Promise<void>
  stage: DeriveStage
  startedAt: number
  startedRevision: number
  worker: Worker
  /** Settle the promise and tear down (used by cancel + completion). */
  settle: () => void
}

const jobs = new Map<string, DeriveJob>()

/** Whether a bake is currently in flight for this topology. */
export function isDeriving(topologyId: string): boolean {
  return jobs.has(topologyId)
}

/** Current stage of the in-flight bake, if any (progress surface for the UI). */
export function derivationStatus(
  topologyId: string,
): { stage: DeriveStage; startedAt: number } | null {
  const job = jobs.get(topologyId)
  return job ? { stage: job.stage, startedAt: job.startedAt } : null
}

/** Terminate an in-flight bake. Returns whether one was running. */
export function cancelDerivation(topologyId: string): boolean {
  const job = jobs.get(topologyId)
  if (!job) return false
  job.settle()
  return true
}

/**
 * Ensure a bake is running for the topology; returns a promise that settles
 * when it finishes (success, error, cancel, or timeout). Deduped — kicking
 * while one is in flight returns the in-flight promise. If the composition
 * revision moved while baking, a follow-up bake is kicked automatically so
 * the artifact converges without waiting for the next request.
 */
export function kickDerivation(topologyId: string, svc: DerivationHost): Promise<void> {
  const existing = jobs.get(topologyId)
  if (existing) return existing.promise

  const inputs = svc.collectDeriveInputs(topologyId)
  if (!inputs) return Promise.resolve()
  const startedRevision = svc.compositionRevisionOf(topologyId)

  const worker = startDeriveWorker()
  let settle: () => void = () => {}
  const promise = new Promise<void>((done) => {
    let settled = false
    const timer = setTimeout(() => {
      svc.recordDeriveError(
        topologyId,
        startedRevision,
        `layout did not finish within ${DERIVE_TIMEOUT_MS / 60_000} minutes`,
      )
      settle()
    }, DERIVE_TIMEOUT_MS)
    settle = () => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      worker.terminate()
      jobs.delete(topologyId)
      done()
    }
    worker.on('message', (data: unknown) => {
      const msg = data as
        | { type: 'progress'; stage: DeriveStage }
        | ({ type: 'result' } & DeriveResult)
        | { type: 'error'; message: string }
      if (msg.type === 'progress') {
        const job = jobs.get(topologyId)
        if (job) job.stage = msg.stage
        return
      }
      if (msg.type === 'result') {
        // the drawing is whole but for what it names; say so where an operator looks
        const issues = msg.scene.issues ?? []
        if (issues.length > 0) {
          const end = (e: { node: string; port?: string }) =>
            e.port ? `${e.node}:${e.port}` : e.node
          const what = issues.map((i) =>
            'link' in i ? `${i.code} ${end(i.link.from)}–${end(i.link.to)}` : `${i.code} ${i.id}`,
          )
          console.warn(
            `[derivation] ${topologyId}: drawn with ${issues.length} issue(s): ${what.join(', ')}`,
          )
        }
        try {
          svc.completeDerivation(topologyId, startedRevision, msg)
        } catch (err) {
          console.error(`[derivation] Failed to persist bake for ${topologyId}:`, err)
        }
      } else if (msg.type === 'error') {
        svc.recordDeriveError(topologyId, startedRevision, msg.message)
      } else {
        // Not the worker's protocol: `node --watch` reports the worker's imports this way.
        return
      }
      settle()
      // Inputs changed mid-bake → what we just wrote is already stale; bake
      // again immediately so viewers converge.
      if (svc.compositionRevisionOf(topologyId) !== startedRevision) {
        void kickDerivation(topologyId, svc)
      }
    })
    worker.on('error', (error: Error) => {
      svc.recordDeriveError(topologyId, startedRevision, error.message || 'derive worker crashed')
      settle()
    })
  })

  jobs.set(topologyId, {
    promise,
    stage: 'resolve',
    startedAt: Date.now(),
    startedRevision,
    worker,
    settle,
  })
  worker.postMessage(inputs)
  return promise
}
