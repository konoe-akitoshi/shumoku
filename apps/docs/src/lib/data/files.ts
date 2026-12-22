import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { Result } from '@praha/byethrow'
import { ErrorFactory } from '@praha/error-factory'
import type { SchemaParseError } from '#lib/shared/valibot.ts'

export class ModelReadError extends ErrorFactory({
  name: 'ModelReadError',
  message: ({ filePath }) => `Failed to read model file: ${filePath}`,
  fields: ErrorFactory.fields<{ filePath: string }>(),
}) {}

export class ModelJsonError extends ErrorFactory({
  name: 'ModelJsonError',
  message: ({ filePath }) => `Invalid JSON in model file: ${filePath}`,
  fields: ErrorFactory.fields<{ filePath: string }>(),
}) {}

export type ModelLoadError = ModelReadError | ModelJsonError | SchemaParseError

export function readText(filePath: string): Result.ResultAsync<string, ModelReadError> {
  return Result.try({
    try: () => readFile(filePath, 'utf8'),
    catch: (cause) => new ModelReadError({ filePath, cause }),
  })
}

export function readBytes(filePath: string): Result.ResultAsync<Uint8Array, ModelReadError> {
  return Result.try({
    try: () => readFile(filePath),
    catch: (cause) => new ModelReadError({ filePath, cause }),
  })
}

/** Every file under `directory`, as sorted paths. */
export async function listFiles(directory: string): Result.ResultAsync<string[], ModelReadError> {
  const entries = await Result.try({
    try: () => readdir(directory, { recursive: true, withFileTypes: true }),
    catch: (cause) => new ModelReadError({ filePath: directory, cause }),
  })
  if (Result.isFailure(entries)) return entries

  return Result.succeed(
    entries.value
      .filter((entry) => entry.isFile())
      .map((entry) => path.join(entry.parentPath, entry.name))
      .sort(),
  )
}

export async function readJsonFile(
  filePath: string,
): Result.ResultAsync<unknown, ModelReadError | ModelJsonError> {
  const text = await readText(filePath)
  if (Result.isFailure(text)) return text

  return Result.try({
    try: () => JSON.parse(text.value) as unknown,
    catch: (cause) => new ModelJsonError({ filePath, cause }),
  })
}

/** The hex SHA-256 digest of `value`. */
export function sha256(value: string | Uint8Array): string {
  return createHash('sha256').update(value).digest('hex')
}
