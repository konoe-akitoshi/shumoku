/**
 * The HTTP + WebSocket listener the Server runs on, apart from the runtime that provides it.
 */

import type { MiddlewareHandler } from 'hono'
import { serveStatic } from 'hono/bun'

/** One open WebSocket connection. The same object stands for it from open to close. */
export interface LiveSocket {
  send(data: string): void
  close(code?: number, reason?: string): void
}

export interface WebSocketRoute<Data> {
  path: string
  /** Decides an upgrade request: a Response refuses it, anything else is the connection's data. */
  admit(req: Request): Response | Data
  open(socket: LiveSocket, data: Data): void
  message(socket: LiveSocket, text: string): void
  close(socket: LiveSocket): void
}

export interface HttpServerOptions<Data> {
  port: number
  hostname: string
  /** How long a connection may stay quiet before it is closed. */
  idleTimeoutSeconds: number
  fetch(req: Request): Response | Promise<Response>
  websocket: WebSocketRoute<Data>
}

export interface HttpServer {
  stop(): void
}

export function serveHttp<Data>(options: HttpServerOptions<Data>): HttpServer {
  const { websocket } = options
  const server = Bun.serve<{ data: Data }>({
    port: options.port,
    hostname: options.hostname,
    // Bun caps idleTimeout at 255 seconds.
    idleTimeout: Math.min(options.idleTimeoutSeconds, 255),
    fetch(req, bun) {
      if (new URL(req.url).pathname !== websocket.path) return options.fetch(req)
      const admitted = websocket.admit(req)
      if (admitted instanceof Response) return admitted
      if (bun.upgrade(req, { data: { data: admitted } })) return undefined
      return new Response('WebSocket upgrade failed', { status: 400 })
    },
    websocket: {
      open(ws) {
        websocket.open(ws, ws.data.data)
      },
      message(ws, message) {
        websocket.message(ws, String(message))
      },
      close(ws) {
        websocket.close(ws)
      },
    },
  })
  return { stop: () => server.stop() }
}

/** Serves the files under `root` and passes on what it does not find. */
export function serveStaticFiles(root: string): MiddlewareHandler {
  return serveStatic({ root })
}
