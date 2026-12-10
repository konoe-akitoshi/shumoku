import { afterEach, describe, expect, it } from 'vitest'
import { type Database, openDatabase } from './sqlite.js'

describe('openDatabase on node:sqlite', () => {
  let db: Database
  afterEach(() => db.close())

  function table(): Database {
    db = openDatabase(':memory:')
    db.exec('CREATE TABLE t (id INTEGER PRIMARY KEY, v TEXT, flag INTEGER)')
    return db
  }
  const values = () =>
    db
      .query<{ v: string }>('SELECT v FROM t ORDER BY id')
      .all()
      .map((r) => r.v)

  it('returns null for a missing row, and the run counts', () => {
    table()
    const insert = db.query('INSERT INTO t (v, flag) VALUES (?, ?)').run('a', true)
    expect(insert).toEqual({ changes: 1, lastInsertRowid: 1 })
    expect(db.query('SELECT flag FROM t WHERE v = ?').get('a')).toEqual({ flag: 1 })
    expect(db.query('SELECT v FROM t WHERE v = ?').get('missing')).toBeNull()
  })

  it('rolls back an inner transaction alone, as a savepoint', () => {
    table()
    const insert = db.prepare('INSERT INTO t (v) VALUES (?)')
    db.transaction(() => {
      insert.run('outer')
      expect(() =>
        db.transaction(() => {
          insert.run('inner')
          throw new Error('inner fails')
        })(),
      ).toThrow('inner fails')
    })()
    expect(values()).toEqual(['outer'])
  })

  it('rolls back the whole transaction when it throws', () => {
    table()
    expect(() =>
      db.transaction(() => {
        db.query('INSERT INTO t (v) VALUES (?)').run('lost')
        throw new Error('fails')
      })(),
    ).toThrow('fails')
    expect(values()).toEqual([])
  })

  it('leaves foreign keys to PRAGMA foreign_keys, as SQLite does', () => {
    db = openDatabase(':memory:')
    db.exec('CREATE TABLE p (id INTEGER PRIMARY KEY)')
    db.exec('CREATE TABLE c (p INTEGER REFERENCES p(id))')
    db.query('INSERT INTO c VALUES (?)').run(1)
    db.exec('PRAGMA foreign_keys = ON')
    expect(() => db.query('INSERT INTO c VALUES (?)').run(2)).toThrow(/FOREIGN KEY/)
  })
})
