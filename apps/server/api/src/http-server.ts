/**
 * The HTTP + WebSocket listener the Server runs on: @hono/node-server for HTTP, ws for `/ws`.
 */

import type { IncomingMessage, Server } from 'node:http'
import type { Duplex } from 'node:stream'
import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import type { MiddlewareHandler } from 'hono'
import { type WebSocket, WebSocketServer } from 'ws'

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
  /**
   * How often each WebSocket is pinged. A socket that has not answered the previous ping by the
   * next one is closed. Defaults to 30 seconds.
   */
  heartbeatIntervalMs?: number
  fetch(req: Request): Response | Promise<Response>
  websocket: WebSocketRoute<Data>
}

export interface HttpServer {
  stop(): void
}

/** The upgrade request as a fetch Request, so `admit` reads its URL and headers as for HTTP. */
function upgradeRequest(incoming: IncomingMessage, hostname: string): Request {
  const url = new URL(incoming.url ?? '/', `http://${incoming.headers.host ?? hostname}`)
  const headers = new Headers()
  for (const [name, value] of Object.entries(incoming.headers)) {
    if (Array.isArray(value)) for (const item of value) headers.append(name, item)
    else if (value !== undefined) headers.set(name, value)
  }
  return new Request(url, { headers })
}

/** Answers an upgrade request with a plain HTTP/1.1 response on the raw socket, then closes it. */
async function answer(socket: Duplex, response: Response): Promise<void> {
  const body = Buffer.from(await response.arrayBuffer())
  const lines = [`HTTP/1.1 ${response.status} ${response.statusText}`]
  response.headers.forEach((value, name) => {
    lines.push(`${name}: ${value}`)
  })
  lines.push(`content-length: ${body.length}`, 'connection: close')
  socket.end(Buffer.concat([Buffer.from(`${lines.join('\r\n')}\r\n\r\n`), body]))
}

/** The path of a request target, or undefined when it is not a path. */
function pathOf(target: string | undefined): string | undefined {
  try {
    return new URL(target ?? '/', 'http://localhost').pathname
  } catch {
    return undefined
  }
}

export function serveHttp<Data>(options: HttpServerOptions<Data>): HttpServer {
  const { websocket } = options
  const server = serve({
    fetch: (req) => options.fetch(req),
    port: options.port,
    hostname: options.hostname,
    serverOptions: {
      // Only `/ws` is upgraded. Elsewhere an upgrade request is an ordinary request, with its
      // method and body, as it was on Bun.serve.
      shouldUpgradeCallback: (req: IncomingMessage) => pathOf(req.url) === websocket.path,
    },
  }) as Server
  // A request that stays quiet longer than this is closed, as Bun's idleTimeout did.
  server.setTimeout(options.idleTimeoutSeconds * 1000)

  // Bun's default limit for one message.
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 * 1024 })
  const answered = new WeakMap<WebSocket, boolean>()

  server.on('upgrade', (incoming: IncomingMessage, socket: Duplex, head: Buffer) => {
    // A client that goes away while it is answered must not take the process down.
    socket.on('error', () => socket.destroy())
    let request: Request
    try {
      request = upgradeRequest(incoming, options.hostname)
    } catch {
      void answer(socket, new Response('Bad Request', { status: 400 })).catch(() =>
        socket.destroy(),
      )
      return
    }
    const admitted = websocket.admit(request)
    if (admitted instanceof Response) {
      void answer(socket, admitted).catch(() => socket.destroy())
      return
    }
    sockets.handleUpgrade(incoming, socket, head, (ws: WebSocket) => {
      // The heartbeat below closes a dead WebSocket; only HTTP requests are timed out.
      incoming.socket.setTimeout(0)
      answered.set(ws, true)
      const live: LiveSocket = {
        send: (data) => ws.send(data),
        close: (code, reason) => ws.close(code, reason),
      }
      websocket.open(live, admitted)
      ws.on('pong', () => answered.set(ws, true))
      ws.on('message', (data) => websocket.message(live, data.toString()))
      // A malformed frame or an oversized message: ws closes the connection, then emits `close`.
      ws.on('error', () => {})
      ws.on('close', () => websocket.close(live))
    })
  })

  // Bun.serve pinged each WebSocket and closed one that stayed silent; ws does neither.
  const heartbeat = setInterval(() => {
    for (const ws of sockets.clients) {
      if (!answered.get(ws)) {
        ws.terminate()
        continue
      }
      answered.set(ws, false)
      ws.ping()
    }
  }, options.heartbeatIntervalMs ?? 30_000)
  heartbeat.unref()

  return {
    stop: () => {
      clearInterval(heartbeat)
      sockets.close()
      server.close()
      server.closeAllConnections()
    },
  }
}

/** Serves the files under `root` and passes on what it does not find. */
export function serveStaticFiles(root: string): MiddlewareHandler {
  return serveStatic({ root })
}
