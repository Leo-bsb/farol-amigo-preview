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
  // Colunas novas precisam existir antes dos CREATE INDEX do schema em bancos antigos.
  migrateProblemEngine();
  const schema = readFileSync(join(here, "schema.sql"), "utf8");
  getDb().exec(schema);
  migrateActionKinds();
}

function tableExists(table: string): boolean {
  const row = getDb()
    .prepare("SELECT 1 AS ok FROM sqlite_master WHERE type = 'table' AND name = ?")
    .get(table) as unknown as { ok: number } | undefined;
  return Boolean(row?.ok);
}

function ensureColumn(table: string, column: string, definition: string): void {
  if (!tableExists(table)) return;
  const columns = getDb().prepare(`PRAGMA table_info(${table})`).all() as unknown as {
    name: string;
  }[];
  if (columns.some((item) => item.name === column)) return;
  getDb().exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
}

/**
 * Expande o schema para o motor de problemas sem quebrar bancos antigos.
 * Em banco novo, as tabelas já nascem completas e os ALTERs são ignorados.
 */
function migrateProblemEngine(): void {
  const db = getDb();

  ensureColumn("organizations", "modules_json", "TEXT");
  ensureColumn("organizations", "billing_status", "TEXT NOT NULL DEFAULT 'trial'");
  ensureColumn("organizations", "asaas_customer_id", "TEXT");
  ensureColumn("organizations", "asaas_subscription_id", "TEXT");
  ensureColumn("organizations", "billing_checkout_url", "TEXT");
  ensureColumn("organizations", "trial_ends_at", "TEXT");
  ensureColumn("organizations", "billing_started_at", "TEXT");
  ensureColumn("actions", "subject_type", "TEXT NOT NULL DEFAULT 'student'");
  ensureColumn("actions", "subject_id", "TEXT");

  ensureColumn("assessments", "org_id", "TEXT");
  ensureColumn("assessments", "professional", "TEXT");
  ensureColumn("assessments", "next_due_at", "TEXT");
  ensureColumn("assessments", "source", "TEXT NOT NULL DEFAULT 'seed'");
  ensureColumn("assessments", "external_id", "TEXT");

  ensureColumn("training_plans", "org_id", "TEXT");
  ensureColumn("training_plans", "started_at", "TEXT");
  ensureColumn("training_plans", "next_review_at", "TEXT");
  ensureColumn("training_plans", "prescribed_sessions_per_week", "INTEGER");
  ensureColumn("training_plans", "source", "TEXT NOT NULL DEFAULT 'seed'");
  ensureColumn("training_plans", "external_id", "TEXT");

  ensureColumn("payments", "org_id", "TEXT");
  ensureColumn("payments", "method", "TEXT");
  ensureColumn("payments", "external_id", "TEXT");
  ensureColumn("payments", "source", "TEXT NOT NULL DEFAULT 'seed'");

  if (tableExists("actions")) {
    db.exec("UPDATE actions SET subject_id = student_id WHERE subject_id IS NULL");
  }
  if (tableExists("assessments")) {
    db.exec(
      "UPDATE assessments SET org_id = (SELECT org_id FROM students WHERE students.id = assessments.student_id) WHERE org_id IS NULL",
    );
  }
  if (tableExists("training_plans")) {
    db.exec(
      "UPDATE training_plans SET org_id = (SELECT org_id FROM students WHERE students.id = training_plans.student_id) WHERE org_id IS NULL",
    );
  }
  if (tableExists("payments")) {
    db.exec(
      "UPDATE payments SET org_id = (SELECT org_id FROM students WHERE students.id = payments.student_id) WHERE org_id IS NULL",
    );
  }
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
         returned_at    TEXT,
         subject_type   TEXT NOT NULL DEFAULT 'student',
         subject_id     TEXT
       )`,
    );
    db.exec(
      `INSERT INTO actions_migrated
         (id, org_id, student_id, risk_score_id, kind, outcome, note, created_by, created_at, returned_at, subject_type, subject_id)
       SELECT id, org_id, student_id, risk_score_id, kind, outcome, note, created_by, created_at, returned_at,
              COALESCE(subject_type, 'student'), COALESCE(subject_id, student_id)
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
  "billing_events",
  "problem_states",
  "email_log",
  "email_settings",
  "imports",
  "payment_attempts",
  "renegotiations",
  "student_contracts",
  "supplier_contracts",
  "equipment_incidents",
  "maintenance_events",
  "maintenance_plans",
  "equipment",
  "class_waitlist",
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
