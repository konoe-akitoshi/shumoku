/**
 * The SQLite surface the Server uses, apart from the driver that provides it.
 * Statements take positional parameters only.
 */

import { createRequire } from 'node:module'
import { DatabaseSync, type SQLInputValue, type StatementSync } from 'node:sqlite'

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
  if (process.versions['bun']) {
    // bun:sqlite has these methods, but its overloads for the parameters do not match the
    // generic tuple above. Loaded on demand: Node cannot resolve `bun:` modules.
    const { Database: BunDatabase } = createRequire(import.meta.url)('bun:sqlite')
    return new BunDatabase(path) as Database
  }
  return new NodeDatabase(path)
}

/** bun:sqlite binds `true` / `false` as 1 / 0 and `undefined` as NULL; node:sqlite refuses them. */
function bindable(params: SqliteValue[]): SQLInputValue[] {
  return params.map((value) => {
    if (value === undefined) return null
    if (typeof value === 'boolean') return value ? 1 : 0
    return value
  })
}

class NodeStatement<Row, Params extends SqliteValue[]> implements Statement<Row, Params> {
  constructor(private readonly statement: StatementSync) {}

  get(...params: Params): Row | null {
    return (this.statement.get(...bindable(params)) as Row | undefined) ?? null
  }

  all(...params: Params): Row[] {
    return this.statement.all(...bindable(params)) as Row[]
  }

  run(...params: Params): RunResult {
    const { changes, lastInsertRowid } = this.statement.run(...bindable(params))
    return { changes: Number(changes), lastInsertRowid }
  }
}

class NodeDatabase implements Database {
  private readonly db: DatabaseSync
  private readonly cache = new Map<string, StatementSync>()
  private savepoints = 0

  constructor(path: string) {
    // bun:sqlite's defaults: foreign keys stay off until `PRAGMA foreign_keys = ON`, and a
    // double-quoted word that names no column is a string.
    this.db = new DatabaseSync(path, {
      enableForeignKeyConstraints: false,
      enableDoubleQuotedStringLiterals: true,
    })
  }

  query<Row = unknown, Params extends SqliteValue[] = SqliteValue[]>(
    sql: string,
  ): Statement<Row, Params> {
    let statement = this.cache.get(sql)
    if (!statement) {
      statement = this.db.prepare(sql)
      this.cache.set(sql, statement)
    }
    return new NodeStatement<Row, Params>(statement)
  }

  prepare<Row = unknown, Params extends SqliteValue[] = SqliteValue[]>(
    sql: string,
  ): Statement<Row, Params> {
    return new NodeStatement<Row, Params>(this.db.prepare(sql))
  }

  exec(sql: string): void {
    this.db.exec(sql)
  }

  transaction<Args extends unknown[], Result>(
    fn: (...args: Args) => Result,
  ): (...args: Args) => Result {
    return (...args: Args): Result => {
      if (!this.db.isTransaction) {
        this.db.exec('BEGIN')
        try {
          const result = fn(...args)
          this.db.exec('COMMIT')
          return result
        } catch (error) {
          this.db.exec('ROLLBACK')
          throw error
        }
      }
      this.savepoints += 1
      const name = `nested_${this.savepoints}`
      this.db.exec(`SAVEPOINT ${name}`)
      try {
        const result = fn(...args)
        this.db.exec(`RELEASE ${name}`)
        return result
      } catch (error) {
        this.db.exec(`ROLLBACK TO ${name}`)
        this.db.exec(`RELEASE ${name}`)
        throw error
      } finally {
        this.savepoints -= 1
      }
    }
  }

  close(): void {
    this.cache.clear()
    this.db.close()
  }
}
