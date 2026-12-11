import { DatabaseSync } from 'node:sqlite'
import { ensureDataDirectories, paths } from './paths.mjs'

export const SCHEMA_VERSION = 1
const schema = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL, updatedAt TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS records (
  id TEXT PRIMARY KEY, entityType TEXT NOT NULL, payload TEXT NOT NULL,
  createdAt TEXT, updatedAt TEXT, version INTEGER NOT NULL DEFAULT 1,
  deviceId TEXT, deletedAt TEXT, migratedAt TEXT
);
CREATE INDEX IF NOT EXISTS idx_records_entity_type ON records(entityType);
CREATE INDEX IF NOT EXISTS idx_records_updated_at ON records(updatedAt);
CREATE INDEX IF NOT EXISTS idx_records_deleted_at ON records(deletedAt);
CREATE TABLE IF NOT EXISTS attachments (
  id TEXT PRIMARY KEY, recordId TEXT NOT NULL, type TEXT NOT NULL, fileName TEXT NOT NULL,
  filePath TEXT NOT NULL, mimeType TEXT, size INTEGER, duration REAL, checksum TEXT, createdAt TEXT NOT NULL,
  FOREIGN KEY(recordId) REFERENCES records(id)
);
CREATE INDEX IF NOT EXISTS idx_attachments_record_id ON attachments(recordId);
CREATE TABLE IF NOT EXISTS changes (
  sequence INTEGER PRIMARY KEY AUTOINCREMENT, recordId TEXT NOT NULL, entityType TEXT NOT NULL,
  operation TEXT NOT NULL, version INTEGER NOT NULL, deviceId TEXT, changedAt TEXT NOT NULL, payload TEXT
);
CREATE INDEX IF NOT EXISTS idx_changes_sequence ON changes(sequence);
CREATE INDEX IF NOT EXISTS idx_changes_record_id ON changes(recordId);
CREATE TABLE IF NOT EXISTS conflicts (
  id TEXT PRIMARY KEY, recordId TEXT NOT NULL, entityType TEXT NOT NULL, baseVersion INTEGER,
  serverVersion INTEGER NOT NULL, proposedPayload TEXT NOT NULL, deviceId TEXT, createdAt TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open'
);
CREATE INDEX IF NOT EXISTS idx_conflicts_record_id ON conflicts(recordId);
CREATE INDEX IF NOT EXISTS idx_conflicts_status ON conflicts(status);
CREATE TABLE IF NOT EXISTS import_batches (
  id TEXT PRIMARY KEY, fileName TEXT NOT NULL, sheetNames TEXT NOT NULL, merged INTEGER NOT NULL DEFAULT 0,
  importedAt TEXT NOT NULL, createdCount INTEGER NOT NULL DEFAULT 0, updatedCount INTEGER NOT NULL DEFAULT 0,
  skippedCount INTEGER NOT NULL DEFAULT 0, sourceMapping TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS idx_import_batches_imported_at ON import_batches(importedAt);
CREATE TABLE IF NOT EXISTS import_batch_items (
  batchId TEXT NOT NULL, recordId TEXT NOT NULL, action TEXT NOT NULL, previousPayload TEXT, createdAt TEXT NOT NULL,
  PRIMARY KEY (batchId, recordId), FOREIGN KEY(batchId) REFERENCES import_batches(id)
);
CREATE INDEX IF NOT EXISTS idx_import_batch_items_batch ON import_batch_items(batchId);
`
export function openDatabase(databasePath = paths.database) {
  ensureDataDirectories()
  const database = new DatabaseSync(databasePath)
  database.exec(schema)
  const now = new Date().toISOString()
  const saved = database.prepare('SELECT value FROM metadata WHERE key = ?').get('databaseCreatedAt')?.value || now
  const upsert = database.prepare('INSERT INTO metadata (key,value,updatedAt) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updatedAt=excluded.updatedAt')
  upsert.run('schemaVersion', String(SCHEMA_VERSION), now)
  upsert.run('databaseCreatedAt', saved, now)
  upsert.run('shadowMode', 'true', now)
  return database
}
export function withTransaction(database, callback) {
  database.exec('BEGIN IMMEDIATE')
  try { const value = callback(); database.exec('COMMIT'); return value } catch (error) { database.exec('ROLLBACK'); throw error }
}
