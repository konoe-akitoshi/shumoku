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
  fetch(req: Request): Response | Promise<Response>
  websocket: WebSocketRoute<Data>
}

export interface HttpServer {
  stop(): void
}

/** The upgrade request as a fetch Request, so `admit` reads its URL and headers as for HTTP. */
function upgradeRequest(incoming: IncomingMessage, url: URL): Request {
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

export function serveHttp<Data>(options: HttpServerOptions<Data>): HttpServer {
  const { websocket } = options
  const server = serve({
    fetch: (req) => options.fetch(req),
    port: options.port,
    hostname: options.hostname,
  }) as Server
  // A request that stays quiet longer than this is closed, as Bun's idleTimeout did.
  server.setTimeout(options.idleTimeoutSeconds * 1000)

  // Bun's default limit for one message.
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 * 1024 })
  server.on('upgrade', (incoming: IncomingMessage, socket: Duplex, head: Buffer) => {
    const url = new URL(incoming.url ?? '/', `http://${incoming.headers.host ?? options.hostname}`)
    const request = upgradeRequest(incoming, url)
    // Elsewhere an upgrade request is an ordinary request, as it was on Bun.serve.
    if (url.pathname !== websocket.path) {
      void Promise.resolve(options.fetch(request))
        .then((response) => answer(socket, response))
        .catch(() => socket.destroy())
      return
    }
    const admitted = websocket.admit(request)
    if (admitted instanceof Response) {
      void answer(socket, admitted).catch(() => socket.destroy())
      return
    }
    sockets.handleUpgrade(incoming, socket, head, (ws: WebSocket) => {
      // A watching client may stay quiet for long; only HTTP requests are timed out.
      incoming.socket.setTimeout(0)
      const live: LiveSocket = {
        send: (data) => ws.send(data),
        close: (code, reason) => ws.close(code, reason),
      }
      websocket.open(live, admitted)
      ws.on('message', (data) => websocket.message(live, data.toString()))
      ws.on('close', () => websocket.close(live))
    })
  })

  return {
    stop: () => {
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
