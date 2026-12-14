import { execFileSync, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { chmod, mkdir, readFile, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const serverDir = fileURLToPath(new URL('..', import.meta.url))
const apiDir = path.join(serverDir, 'api')
const credentialDir = path.join(serverDir, '.shumoku')
const credentialPath = path.join(credentialDir, 'dev-api-token')

async function createCredential(): Promise<string> {
  const token = randomBytes(32).toString('hex')
  await mkdir(credentialDir, { recursive: true, mode: 0o700 })
  await writeFile(credentialPath, `${token}\n`, { mode: 0o600 })
  await chmod(credentialDir, 0o700)
  await chmod(credentialPath, 0o600)
  return token
}

async function removeCredential(token: string): Promise<void> {
  try {
    const current = (await readFile(credentialPath, 'utf8')).trim()
    if (current === token) await unlink(credentialPath)
  } catch {
    // The credential may already have been replaced or removed by another dev process.
  }
}

async function main(): Promise<void> {
  const host = process.env['HOST'] ?? '127.0.0.1'

  if (host !== '127.0.0.1' && host !== '::1' && host !== '[::1]') {
    throw new Error('The development API token requires a loopback HOST')
  }

  // The sandbox reads the prebuilt guest prelude. `--watch` below doesn't rebuild it.
  execFileSync(process.execPath, ['build-guest-prelude.js'], { cwd: apiDir, stdio: 'inherit' })

  const token = await createCredential()

  console.log(`[Dev API] Bearer credential ready at ${credentialPath}`)
  console.log(`[Dev API] Listening on loopback (${host}); the token will not be printed`)

  let exitCode = 1
  try {
    const child = spawn(
      process.execPath,
      [
        '--use-env-proxy',
        '--import',
        'tsx',
        '--import',
        './scripts/sql-text-hooks.mjs',
        '--watch',
        'src/index.ts',
      ],
      {
        cwd: apiDir,
        env: {
          ...process.env,
          HOST: host,
          NODE_ENV: 'development',
          SHUMOKU_DEV_API_TOKEN: token,
        },
        stdio: 'inherit',
      },
    )
    const exited = once(child, 'exit')

    const forward = (signal: NodeJS.Signals) => {
      child.kill(signal)
    }
    process.on('SIGINT', () => forward('SIGINT'))
    process.on('SIGTERM', () => forward('SIGTERM'))

    const [code] = (await exited) as [number | null, NodeJS.Signals | null]
    exitCode = code ?? 1
  } finally {
    await removeCredential(token)
  }

  process.exit(exitCode)
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error)
  console.error(`[Dev API] ${message}`)
  process.exit(1)
})
