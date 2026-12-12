import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import * as schema from "./schema";
import { config } from "../config";

export function createDb(dbPath: string = config.databasePath) {
  if (dbPath !== ":memory:") {
    mkdirSync(dirname(dbPath), { recursive: true });
  }

  const sqlite = new Database(dbPath, { create: true });
  sqlite.exec("PRAGMA journal_mode = WAL;");
  sqlite.exec("PRAGMA foreign_keys = ON;");

  // Ensure tables exist without requiring a separate migration step on first run
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      telegram_id TEXT NOT NULL UNIQUE,
      username TEXT,
      first_name TEXT NOT NULL,
      photo_url TEXT,
      role TEXT NOT NULL DEFAULT 'member',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sites (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      site_key TEXT NOT NULL UNIQUE,
      api_key_hash TEXT,
      api_key_prefix TEXT,
      position INTEGER,
      title TEXT NOT NULL,
      url TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      tags_json TEXT NOT NULL DEFAULT '[]',
      banner_url TEXT,
      moderation_status TEXT NOT NULL DEFAULT 'pending',
      rejection_reason TEXT,
      health_status TEXT NOT NULL DEFAULT 'unknown',
      fail_count INTEGER NOT NULL DEFAULT 0,
      last_http_status INTEGER,
      last_latency_ms INTEGER,
      last_checked_at TEXT,
      last_online_at TEXT,
      clicks_in INTEGER NOT NULL DEFAULT 0,
      clicks_out INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS sites_position_idx ON sites(position);
    CREATE INDEX IF NOT EXISTS sites_moderation_health_idx ON sites(moderation_status, health_status);
    CREATE INDEX IF NOT EXISTS sites_owner_idx ON sites(owner_id);

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_id TEXT,
      actor_name TEXT NOT NULL,
      action TEXT NOT NULL,
      target_site_id TEXT,
      details TEXT,
      created_at TEXT NOT NULL
    );
  `);

  const db = drizzle(sqlite, { schema });
  return { db, sqlite };
}

const defaultInstance = createDb();
export const db = defaultInstance.db;
export const sqlite = defaultInstance.sqlite;
export type AppDb = typeof db;
