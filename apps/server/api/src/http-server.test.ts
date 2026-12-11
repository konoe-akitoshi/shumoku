import { connect, createServer, type Socket } from 'node:net'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { type HttpServer, type LiveSocket, serveHttp } from './http-server.js'

async function freePort(): Promise<number> {
  const probe = createServer()
  await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', resolve))
  const address = probe.address()
  await new Promise<void>((resolve) => probe.close(() => resolve()))
  if (!address || typeof address === 'string') throw new Error('no port')
  return address.port
}

/**
 * Writes raw bytes to the server and resolves with what it sends, once the server closes the
 * connection or what it sent ends with `last`.
 */
function exchange(port: number, request: string, last?: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = connect(port, '127.0.0.1', () => socket.write(request))
    let received = ''
    socket.on('data', (chunk: Buffer) => {
      received += chunk.toString('latin1')
      if (last && received.endsWith(last)) {
        socket.destroy()
        resolve(received)
      }
    })
    socket.on('close', () => resolve(received))
    socket.on('error', reject)
  })
}

const handshake = (host: string) =>
  [
    'GET /ws HTTP/1.1',
    `Host: ${host}`,
    'Connection: Upgrade',
    'Upgrade: websocket',
    'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==',
    'Sec-WebSocket-Version: 13',
    '',
    '',
  ].join('\r\n')

/** Opens a WebSocket by hand, so the test controls every byte the client sends. */
function rawWebSocket(port: number): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = connect(port, '127.0.0.1', () => socket.write(handshake('127.0.0.1')))
    socket.once('data', (chunk) => {
      if (chunk.toString('latin1').startsWith('HTTP/1.1 101')) resolve(socket)
      else reject(new Error(chunk.toString('latin1')))
    })
    socket.on('error', reject)
  })
}

describe('serveHttp', () => {
  let server: HttpServer | undefined
  let port = 0
  const closed: LiveSocket[] = []

  afterEach(() => {
    server?.stop()
    server = undefined
    closed.length = 0
  })

  async function start(heartbeatIntervalMs = 30_000): Promise<void> {
    port = await freePort()
    server = serveHttp({
      port,
      hostname: '127.0.0.1',
      idleTimeoutSeconds: 30,
      heartbeatIntervalMs,
      fetch: async (req) => new Response(`${req.method} ${await req.text()}`),
      websocket: {
        path: '/ws',
        admit: () => ({}),
        open: () => {},
        message: () => {},
        close: (socket) => closed.push(socket),
      },
    })
    await new Promise((resolve) => setTimeout(resolve, 50))
  }

  const answers = async () => (await fetch(`http://127.0.0.1:${port}/`)).text()

  it('refuses an upgrade request whose Host is not a URL and keeps serving', async () => {
    await start()
    const response = await exchange(port, handshake('['))
    expect(response).toMatch(/^HTTP\/1\.1 400/)
    expect(await answers()).toBe('GET ')
  })

  it('closes a WebSocket that sends an unmasked frame and keeps serving', async () => {
    await start()
    const socket = await rawWebSocket(port)
    const gone = new Promise((resolve) => socket.on('close', resolve))
    socket.write(Buffer.from([0x81, 0x02, 0x68, 0x69]))
    await gone
    expect(await answers()).toBe('GET ')
  })

  it('closes a WebSocket that stops answering pings', async () => {
    await start(50)
    const socket = await rawWebSocket(port)
    await new Promise((resolve) => socket.on('close', resolve))
    await vi.waitFor(() => expect(closed).toHaveLength(1))
  })

  it('passes an upgrade request elsewhere to the app with its method and body', async () => {
    await start()
    const response = await exchange(
      port,
      [
        'POST /echo HTTP/1.1',
        'Host: 127.0.0.1',
        'Connection: Upgrade, HTTP2-Settings',
        'Upgrade: h2c',
        'HTTP2-Settings: AAMAAABkAAQCAAAAAAIAAAAA',
        'Content-Length: 5',
        '',
        'hello',
      ].join('\r\n'),
      'POST hello',
    )
    expect(response).toMatch(/^HTTP\/1\.1 200/)
  })
})
