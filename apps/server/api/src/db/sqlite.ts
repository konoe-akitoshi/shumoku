/**
 * The SQLite surface the Server uses, apart from the driver that provides it.
 * Statements take positional parameters only.
 */

import { Database as BunDatabase } from 'bun:sqlite'

export type SqliteValue = string | number | bigint | boolean | null | Uint8Array

export interface RunResult {
  changes: number
  lastInsertRowid: number | bigint
}

export interface Statement<Row = unknown, Params extends SqliteValue[] = SqliteValue[]> {
  /** The first row, or `null` when there is none. */
  get(...params: Params): Row | null
  all(...params: Params): Row[]
  run(...params: Params): RunResult
}

export interface Database {
  /** A statement the connection caches by its SQL text. */
  query<Row = unknown, Params extends SqliteValue[] = SqliteValue[]>(
    sql: string,
  ): Statement<Row, Params>
  prepare<Row = unknown, Params extends SqliteValue[] = SqliteValue[]>(
    sql: string,
  ): Statement<Row, Params>
  /** Runs one or more statements without parameters. */
  exec(sql: string): void
  /**
   * Wraps `fn` in BEGIN / COMMIT, rolling back when it throws. Called inside
   * another transaction, it runs as a SAVEPOINT.
   */
  transaction<Args extends unknown[], Result>(
    fn: (...args: Args) => Result,
  ): (...args: Args) => Result
  close(): void
}

/** Opens the database file at `path` (`':memory:'` for an in-memory one). */
export function openDatabase(path: string): Database {
  // bun:sqlite has these methods, but its overloads for the parameters do not match the generic
  // tuple above.
  return new BunDatabase(path) as unknown as Database
}
