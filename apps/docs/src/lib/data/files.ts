import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'

/** Every file under `directory`, as sorted paths. */
export async function listFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { recursive: true, withFileTypes: true })

  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath, entry.name))
    .sort()
}

export async function readJsonFile(filePath: string): Promise<unknown> {
  const text = await readFile(filePath, 'utf8')
  try {
    return JSON.parse(text)
  } catch (cause) {
    throw new Error(`Invalid JSON: ${filePath}`, { cause })
  }
}

/** The hex SHA-256 digest of `value`. */
export function sha256(value: string | Uint8Array): string {
  return createHash('sha256').update(value).digest('hex')
}
