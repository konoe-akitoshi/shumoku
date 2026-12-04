// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only

import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import migration042 from '../../src/db/migrations/042_identity_keys_by_field.sql'
import { getDatabase, setupTempDb, type TempDb } from './helper.ts'

let db_: TempDb
beforeAll(() => {
  db_ = setupTempDb()
})
afterAll(() => db_.teardown())

describe('migration 042 — identity rows are named by the configuration field', () => {
  test('renames mgmtIp, ifName and vendor:<ns>, and drops a row already held under the new name', () => {
    const db = getDatabase()
    db.query(
      "INSERT INTO topologies (id, name, created_at, updated_at) VALUES ('t42', 't42', 0, 0)",
    ).run()
    const entity = (id: string, kind: string, parent: string | null) =>
      db
        .query(
          `INSERT INTO entity_registry (id, topology_id, kind, parent_id, first_seen_at, last_seen_at)
           VALUES (?, 't42', ?, ?, 0, 0)`,
        )
        .run(id, kind, parent)
    entity('N', 'node', null)
    entity('P', 'port', 'N')
    const key = (id: string, kind: string, parent: string, k: string, v: string, src: string) =>
      db
        .query(
          `INSERT INTO entity_identity_key (topology_id, entity_id, kind, parent_id, key, value, source_id)
           VALUES ('t42', ?, ?, ?, ?, ?, ?)`,
        )
        .run(id, kind, parent, k, v, src)
    key('N', 'node', '', 'mgmtIp', '10.0.0.1', 'a')
    key('N', 'node', '', 'vendor:netbox-device-id', '42', 'a')
    key('N', 'node', '', 'chassisId', 'aa:bb', 'a')
    key('P', 'port', 'N', 'ifName', 'Gi0/1', 'a')
    // already under the new name: the old row is the same claim and goes
    key('N', 'node', '', 'mgmtIp', '10.0.0.2', 'b')
    key('N', 'node', '', 'address', '10.0.0.2', 'b')

    db.query(
      `INSERT INTO contribution_source (topology_id, source_id, attachment_id, last_status, last_ok_at)
       VALUES ('t42', 'a', NULL, 'ok', 1)`,
    ).run()
    const port = Number(
      db
        .query(
          `INSERT INTO contribution_element (topology_id, source_id, local_id, kind, parent_local_id, presence)
           VALUES ('t42', 'a', 'n', 'node', NULL, 'present')`,
        )
        .run().lastInsertRowid,
    )
    db.query(
      `INSERT INTO contribution_identity (element_id, topology_id, source_id, key_type, key_value)
       VALUES (?, 't42', 'a', 'ifName', 'Gi0/1')`,
    ).run(port)

    db.exec(migration042)

    const registry = db
      .query(
        "SELECT entity_id, key, value, source_id FROM entity_identity_key WHERE topology_id = 't42' ORDER BY entity_id, key, value",
      )
      .all()
    expect(registry).toEqual([
      { entity_id: 'N', key: 'address', value: '10.0.0.1', source_id: 'a' },
      { entity_id: 'N', key: 'address', value: '10.0.0.2', source_id: 'b' },
      { entity_id: 'N', key: 'chassisId', value: 'aa:bb', source_id: 'a' },
      { entity_id: 'N', key: 'vendorId:netbox-device-id', value: '42', source_id: 'a' },
      { entity_id: 'P', key: 'name', value: 'Gi0/1', source_id: 'a' },
    ])
    const contribution = db
      .query("SELECT key_type, key_value FROM contribution_identity WHERE topology_id = 't42'")
      .all()
    expect(contribution).toEqual([{ key_type: 'name', key_value: 'Gi0/1' }])
  })
})
