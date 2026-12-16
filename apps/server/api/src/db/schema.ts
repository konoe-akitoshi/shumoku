/// <reference path="./sql.d.ts" />
/**
 * Database Migration System
 * SQL migrations are imported as strings: Rolldown's `text` module type embeds them in the bundle, and
 * scripts/sql-text-hooks.mjs (or vitest.config.ts under tests) loads them when running from
 * source or the tsc output.
 */

// Import migration SQL files (Rolldown's `text` module type embeds them as strings)
import migration001 from './migrations/001_initial.sql'
import migration002 from './migrations/002_health_check.sql'
import migration003 from './migrations/003_topology_data_sources.sql'
import migration004 from './migrations/004_topology_source_options.sql'
import migration005 from './migrations/005_auth.sql'
import migration006 from './migrations/006_share_tokens.sql'
import migration007 from './migrations/007_grafana_alerts.sql'
import migration008 from './migrations/008_topology_observations.sql'
import migration010 from './migrations/010_manual_as_source.sql'
import migration011 from './migrations/011_manual_graph_to_config.sql'
import migration012 from './migrations/012_resolved_graph_cache.sql'
import migration013 from './migrations/013_drop_legacy_source_columns.sql'
import migration014 from './migrations/014_manual_graph_to_observations.sql'
import migration016 from './migrations/016_contribution_store.sql'
import migration017 from './migrations/017_drop_dead_tables.sql'
import migration018 from './migrations/018_composition_modes.sql'
import migration019 from './migrations/019_fix_contribution_link_local_id_nullable.sql'
import migration020 from './migrations/020_topology_scope.sql'
import migration021 from './migrations/021_topology_scope_criteria.sql'
import migration022 from './migrations/022_topology_composition_mode.sql'
import migration023 from './migrations/023_contribution_content_hash.sql'
import migration024 from './migrations/024_signal_streams.sql'
import migration025 from './migrations/025_entity_registry.sql'
import migration026 from './migrations/026_metrics_mapping.sql'
import migration027 from './migrations/027_entity_retire_counter.sql'
import migration028 from './migrations/028_metrics_mapping_pk_source.sql'
import migration029 from './migrations/029_entity_identity_key_source.sql'
import migration030 from './migrations/030_entity_element.sql'
import migration031 from './migrations/031_discovery_config.sql'
import migration032 from './migrations/032_deep_read_rename.sql'
import migration033 from './migrations/033_auth_principals.sql'
import {
  migrateContributionsToNetworkModel,
  migrateObservationsToNetworkModel,
} from './migrations/034_contribution_network_model.js'
import {
  migrateContributionsToConfiguration,
  migrateObservationsToConfiguration,
} from './migrations/035_configuration_layers.js'
import {
  addResolvedRecordColumn,
  migrateContributionsToDeviceAttributes,
  migrateObservationsToDeviceAttributes,
} from './migrations/036_device_attributes.js'
import migration037 from './migrations/037_device_access.sql'
import migration038 from './migrations/038_alert_collection.sql'
import migration039 from './migrations/039_data_source_polling.sql'
import migration040 from './migrations/040_drop_source_contribution_columns.sql'
import migration041 from './migrations/041_bake_keeps_model.sql'
import migration042 from './migrations/042_identity_keys_by_field.sql'
import migration043 from './migrations/043_snmp_source.sql'
import migration044 from './migrations/044_api_tokens.sql'
import type { Database } from './sqlite.js'

/** A migration: SQL to run, or code for a change SQL can't express, such as reshaping JSON. */
type Migration = { name: string; sql: string } | { name: string; run: (db: Database) => void }

/** Ordered list of all migrations */
const MIGRATIONS: Migration[] = [
  { name: '001_initial.sql', sql: migration001 },
  { name: '002_health_check.sql', sql: migration002 },
  { name: '003_topology_data_sources.sql', sql: migration003 },
  { name: '004_topology_source_options.sql', sql: migration004 },
  { name: '005_auth.sql', sql: migration005 },
  { name: '006_share_tokens.sql', sql: migration006 },
  { name: '007_grafana_alerts.sql', sql: migration007 },
  { name: '008_topology_observations.sql', sql: migration008 },
  { name: '010_manual_as_source.sql', sql: migration010 },
  { name: '011_manual_graph_to_config.sql', sql: migration011 },
  { name: '012_resolved_graph_cache.sql', sql: migration012 },
  { name: '013_drop_legacy_source_columns.sql', sql: migration013 },
  { name: '014_manual_graph_to_observations.sql', sql: migration014 },
  { name: '016_contribution_store.sql', sql: migration016 },
  { name: '017_drop_dead_tables.sql', sql: migration017 },
  { name: '018_composition_modes.sql', sql: migration018 },
  { name: '019_fix_contribution_link_local_id_nullable.sql', sql: migration019 },
  { name: '020_topology_scope.sql', sql: migration020 },
  { name: '021_topology_scope_criteria.sql', sql: migration021 },
  { name: '022_topology_composition_mode.sql', sql: migration022 },
  { name: '023_contribution_content_hash.sql', sql: migration023 },
  { name: '024_signal_streams.sql', sql: migration024 },
  { name: '025_entity_registry.sql', sql: migration025 },
  { name: '026_metrics_mapping.sql', sql: migration026 },
  { name: '027_entity_retire_counter.sql', sql: migration027 },
  { name: '028_metrics_mapping_pk_source.sql', sql: migration028 },
  { name: '029_entity_identity_key_source.sql', sql: migration029 },
  { name: '030_entity_element.sql', sql: migration030 },
  { name: '031_discovery_config.sql', sql: migration031 },
  { name: '032_deep_read_rename.sql', sql: migration032 },
  { name: '033_auth_principals.sql', sql: migration033 },
  {
    name: '034_contribution_network_model',
    run: (db) => {
      migrateContributionsToNetworkModel(db)
      migrateObservationsToNetworkModel(db)
    },
  },
  {
    name: '035_configuration_layers',
    run: (db) => {
      migrateContributionsToConfiguration(db)
      migrateObservationsToConfiguration(db)
    },
  },
  {
    name: '036_device_attributes',
    run: (db) => {
      addResolvedRecordColumn(db)
      migrateContributionsToDeviceAttributes(db)
      migrateObservationsToDeviceAttributes(db)
    },
  },
  { name: '037_device_access.sql', sql: migration037 },
  { name: '038_alert_collection.sql', sql: migration038 },
  { name: '039_data_source_polling.sql', sql: migration039 },
  { name: '040_drop_source_contribution_columns.sql', sql: migration040 },
  { name: '041_bake_keeps_model.sql', sql: migration041 },
  { name: '042_identity_keys_by_field.sql', sql: migration042 },
  { name: '043_snmp_source.sql', sql: migration043 },
  { name: '044_api_tokens.sql', sql: migration044 },
]

interface MigrationRecord {
  id: number
  name: string
  applied_at: number
}

/**
 * Initialize migration tracking table
 */
function initMigrationTable(db: Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS migrations (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      applied_at INTEGER NOT NULL
    )
  `)
}

/**
 * Get list of applied migrations
 */
function getAppliedMigrations(db: Database): Set<string> {
  const rows = db.query('SELECT name FROM migrations').all() as { name: string }[]
  return new Set(rows.map((r) => r.name))
}

/**
 * Migrate from old schema_version system to new migrations table
 * Maps old version numbers to migration files
 */
function migrateFromSchemaVersion(db: Database): void {
  // Check if settings table exists (old system)
  const tableExists = db
    .query("SELECT name FROM sqlite_master WHERE type='table' AND name='settings'")
    .get()

  if (!tableExists) {
    return // Fresh database, no old system
  }

  // Check if old schema_version exists
  const versionResult = db
    .query("SELECT value FROM settings WHERE key = 'schema_version'")
    .get() as { value: string } | undefined

  if (!versionResult) {
    return // No old system or already migrated
  }

  const oldVersion = Number.parseInt(versionResult.value, 10)
  console.log(`[Migration] Migrating from schema_version ${oldVersion} to file-based system`)

  // Map old versions to migration files
  const versionToMigration: Record<number, string[]> = {
    1: ['001_initial.sql'],
    2: ['001_initial.sql'],
    3: ['001_initial.sql', '002_health_check.sql'],
  }

  const appliedMigrations = versionToMigration[oldVersion] || ['001_initial.sql']

  // Mark these migrations as already applied
  const now = Date.now()
  for (const migration of appliedMigrations) {
    db.query('INSERT OR IGNORE INTO migrations (name, applied_at) VALUES (?, ?)').run(
      migration,
      now,
    )
  }

  // Remove old schema_version
  db.query("DELETE FROM settings WHERE key = 'schema_version'").run()

  console.log(`[Migration] Marked ${appliedMigrations.length} migrations as applied`)
}

/**
 * Execute SQL from a migration string
 */
function applyMigration(db: Database, name: string, sql: string): void {
  // Remove comment lines and split by semicolons
  const cleanedSql = sql
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')

  const statements = cleanedSql
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s.length > 0)

  for (const statement of statements) {
    try {
      db.exec(statement)
    } catch (error) {
      // Ignore "column already exists" errors for idempotency
      const msg = error instanceof Error ? error.message : String(error)
      if (msg.includes('duplicate column name') || msg.includes('already exists')) {
        console.log(`[Migration] Skipping (already exists): ${statement.slice(0, 50)}...`)
      } else {
        throw error
      }
    }
  }

  // Record migration as applied
  db.query('INSERT INTO migrations (name, applied_at) VALUES (?, ?)').run(name, Date.now())
}

/**
 * Run all pending migrations
 */
export function runMigrations(db: Database): void {
  // Initialize migration tracking table
  initMigrationTable(db)

  // Migrate from old schema_version if needed
  migrateFromSchemaVersion(db)

  // Get applied migrations
  const applied = getAppliedMigrations(db)

  // Find pending migrations
  const pending = MIGRATIONS.filter((m) => !applied.has(m.name))

  if (pending.length === 0) {
    console.log('[Migration] Database is up to date')
    return
  }

  console.log(`[Migration] Applying ${pending.length} migration(s)...`)

  for (const migration of pending) {
    console.log(`[Migration] Applying: ${migration.name}`)
    if ('run' in migration) {
      db.transaction(() => {
        migration.run(db)
        db.query('INSERT INTO migrations (name, applied_at) VALUES (?, ?)').run(
          migration.name,
          Date.now(),
        )
      })()
    } else {
      applyMigration(db, migration.name, migration.sql)
    }
  }

  console.log('[Migration] All migrations applied successfully')
}

/**
 * Get migration status for debugging
 */
export function getMigrationStatus(db: Database): {
  applied: MigrationRecord[]
  pending: string[]
} {
  initMigrationTable(db)

  const applied = db.query('SELECT * FROM migrations ORDER BY id').all() as MigrationRecord[]
  const appliedNames = new Set(applied.map((m) => m.name))
  const pending = MIGRATIONS.filter((m) => !appliedNames.has(m.name)).map((m) => m.name)

  return { applied, pending }
}
