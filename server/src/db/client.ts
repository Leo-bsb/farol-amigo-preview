import { DatabaseSync } from "node:sqlite";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

export const DATA_DIR = resolve(here, "../../data");
export const DB_PATH = process.env.FAROL_DB_PATH
  ? resolve(process.env.FAROL_DB_PATH)
  : join(DATA_DIR, "farol.db");

let connection: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (connection) return connection;

  if (!existsSync(dirname(DB_PATH))) mkdirSync(dirname(DB_PATH), { recursive: true });

  connection = new DatabaseSync(DB_PATH);
  connection.exec("PRAGMA journal_mode = WAL");
  connection.exec("PRAGMA foreign_keys = ON");
  connection.exec("PRAGMA synchronous = NORMAL");
  connection.exec("PRAGMA cache_size = -32000");
  connection.exec("PRAGMA mmap_size = 268435456");
  connection.exec("PRAGMA temp_store = MEMORY");
  return connection;
}

/** Aplica o DDL idempotente. */
export function migrate(): void {
  const schema = readFileSync(join(here, "schema.sql"), "utf8");
  getDb().exec(schema);
  migrateActionKinds();
}

/**
 * Bancos anteriores à v4 têm `actions.kind` limitado a call/email/visit.
 * SQLite não altera CHECK: reconstruímos a tabela uma vez, preservando linhas
 * e recriando os índices. Em banco novo o schema já nasce com `whatsapp`.
 */
function migrateActionKinds(): void {
  const row = getDb()
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'actions'")
    .get() as unknown as { sql: string } | undefined;
  if (!row?.sql || row.sql.includes("'whatsapp'")) return;

  const db = getDb();
  db.exec("PRAGMA foreign_keys = OFF");
  try {
    db.exec("BEGIN");
    db.exec("DROP TABLE IF EXISTS actions_migrated");
    db.exec(
      `CREATE TABLE actions_migrated (
         id             TEXT PRIMARY KEY,
         org_id         TEXT NOT NULL REFERENCES organizations(id),
         student_id     TEXT NOT NULL REFERENCES students(id),
         risk_score_id  TEXT REFERENCES risk_scores(id) ON DELETE SET NULL,
         kind           TEXT NOT NULL CHECK (kind IN ('call', 'email', 'visit', 'whatsapp')),
         outcome        TEXT NOT NULL CHECK (outcome IN ('pending', 'reached', 'returned', 'refused', 'no_answer')),
         note           TEXT,
         created_by     TEXT NOT NULL,
         created_at     TEXT NOT NULL,
         returned_at    TEXT
       )`,
    );
    db.exec(
      `INSERT INTO actions_migrated
         (id, org_id, student_id, risk_score_id, kind, outcome, note, created_by, created_at, returned_at)
       SELECT id, org_id, student_id, risk_score_id, kind, outcome, note, created_by, created_at, returned_at
         FROM actions`,
    );
    db.exec("DROP TABLE actions");
    db.exec("ALTER TABLE actions_migrated RENAME TO actions");
    db.exec("CREATE INDEX IF NOT EXISTS idx_actions_org_created ON actions (org_id, created_at)");
    db.exec(
      "CREATE INDEX IF NOT EXISTS idx_actions_student_created ON actions (student_id, created_at)",
    );
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  } finally {
    db.exec("PRAGMA foreign_keys = ON");
  }
}

export function closeDb(): void {
  if (!connection) return;
  connection.close();
  connection = null;
}

const TABLES = [
  "email_log",
  "email_settings",
  "imports",
  "actions",
  "risk_scores",
  "assessments",
  "training_plans",
  "payments",
  "attendance",
  "enrollments",
  "classes",
  "students",
  "units",
  "settings",
  "organizations",
];

/** Remove todas as tabelas (usado pelo seed e pelo reseed). */
export function resetDb(): void {
  const db = getDb();
  db.exec("PRAGMA foreign_keys = OFF");
  for (const table of TABLES) db.exec(`DROP TABLE IF EXISTS ${table}`);
  db.exec("PRAGMA foreign_keys = ON");
  migrate();
}

/** Utilitário: executa um bloco em transação manual (node:sqlite não tem .transaction). */
export function inTransaction<T>(fn: () => T): T {
  const db = getDb();
  db.exec("BEGIN");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
