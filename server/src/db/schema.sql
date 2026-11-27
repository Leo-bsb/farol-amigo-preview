-- Farol Amigo — schema portátil (TEXT/INTEGER), idempotente.
-- Booleanos gravados como 0/1; datas como ISO (YYYY-MM-DD ou ISO completo).

CREATE TABLE IF NOT EXISTS organizations (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  segment     TEXT NOT NULL CHECK (segment IN ('academia', 'escola')),
  city        TEXT NOT NULL,
  plan        TEXT NOT NULL,
  created_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS units (
  id       TEXT PRIMARY KEY,
  org_id   TEXT NOT NULL REFERENCES organizations(id),
  name     TEXT NOT NULL,
  address  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS students (
  id                TEXT PRIMARY KEY,
  org_id            TEXT NOT NULL REFERENCES organizations(id),
  unit_id           TEXT NOT NULL REFERENCES units(id),
  name              TEXT NOT NULL,
  email             TEXT NOT NULL,
  phone             TEXT NOT NULL,
  plan_name         TEXT NOT NULL,
  plan_value_cents  INTEGER NOT NULL,
  joined_at         TEXT NOT NULL,
  status            TEXT NOT NULL CHECK (status IN ('active', 'cancelled')),
  cancelled_at      TEXT,
  cancel_reason     TEXT
);

CREATE TABLE IF NOT EXISTS classes (
  id            TEXT PRIMARY KEY,
  org_id        TEXT NOT NULL REFERENCES organizations(id),
  unit_id       TEXT NOT NULL REFERENCES units(id),
  name          TEXT NOT NULL,
  modality      TEXT NOT NULL,
  weekday       INTEGER NOT NULL,
  start_time    TEXT NOT NULL,
  duration_min  INTEGER NOT NULL,
  capacity      INTEGER NOT NULL,
  instructor    TEXT NOT NULL,
  level         TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS enrollments (
  id          TEXT PRIMARY KEY,
  student_id  TEXT NOT NULL REFERENCES students(id),
  class_id    TEXT NOT NULL REFERENCES classes(id),
  started_at  TEXT NOT NULL,
  ended_at    TEXT
);

CREATE TABLE IF NOT EXISTS attendance (
  id          TEXT PRIMARY KEY,
  student_id  TEXT NOT NULL REFERENCES students(id),
  class_id    TEXT REFERENCES classes(id),
  date        TEXT NOT NULL,
  present     INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS payments (
  id            TEXT PRIMARY KEY,
  student_id    TEXT NOT NULL REFERENCES students(id),
  due_date      TEXT NOT NULL,
  paid_at       TEXT,
  amount_cents  INTEGER NOT NULL,
  status        TEXT NOT NULL CHECK (status IN ('paid', 'late', 'open'))
);

CREATE TABLE IF NOT EXISTS assessments (
  id          TEXT PRIMARY KEY,
  student_id  TEXT NOT NULL REFERENCES students(id),
  date        TEXT NOT NULL,
  type        TEXT NOT NULL
);

-- Plano de treino: o Farol não prescreve série; só lê status/data para antecipar
-- aluno sem acompanhamento.
CREATE TABLE IF NOT EXISTS training_plans (
  id          TEXT PRIMARY KEY,
  student_id  TEXT NOT NULL REFERENCES students(id),
  updated_at  TEXT NOT NULL,
  status      TEXT NOT NULL CHECK (status IN ('active', 'stale')),
  instructor  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS risk_scores (
  id                   TEXT PRIMARY KEY,
  org_id               TEXT NOT NULL REFERENCES organizations(id),
  student_id           TEXT NOT NULL REFERENCES students(id),
  snapshot_date        TEXT NOT NULL,
  score                INTEGER NOT NULL,
  band                 TEXT NOT NULL CHECK (band IN ('high', 'mid', 'low')),
  reasons_json         TEXT NOT NULL,
  value_at_risk_cents  INTEGER NOT NULL,
  created_at           TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS actions (
  id               TEXT PRIMARY KEY,
  org_id           TEXT NOT NULL REFERENCES organizations(id),
  student_id       TEXT NOT NULL REFERENCES students(id),
  risk_score_id    TEXT REFERENCES risk_scores(id) ON DELETE SET NULL,
  kind             TEXT NOT NULL CHECK (kind IN ('call', 'email', 'visit', 'whatsapp')),
  outcome          TEXT NOT NULL CHECK (outcome IN ('pending', 'reached', 'returned', 'refused', 'no_answer')),
  note             TEXT,
  created_by       TEXT NOT NULL,
  created_at       TEXT NOT NULL,
  returned_at      TEXT
);

CREATE TABLE IF NOT EXISTS settings (
  org_id            TEXT PRIMARY KEY REFERENCES organizations(id),
  weights_json      TEXT NOT NULL,
  combo_multiplier  REAL NOT NULL,
  high_threshold    INTEGER NOT NULL,
  mid_threshold     INTEGER NOT NULL,
  updated_at        TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS imports (
  id             TEXT PRIMARY KEY,
  org_id         TEXT NOT NULL REFERENCES organizations(id),
  file_name      TEXT NOT NULL,
  rows           INTEGER NOT NULL,
  inserted       INTEGER NOT NULL,
  updated        INTEGER NOT NULL,
  skipped        INTEGER NOT NULL,
  warnings_json  TEXT NOT NULL,
  created_at     TEXT NOT NULL
);

-- E-mail de segunda: preferências por organização e histórico de disparos.
CREATE TABLE IF NOT EXISTS email_settings (
  org_id           TEXT PRIMARY KEY REFERENCES organizations(id) ON DELETE CASCADE,
  enabled          INTEGER NOT NULL DEFAULT 1,
  recipients_json  TEXT NOT NULL,
  weekday          INTEGER NOT NULL DEFAULT 1,
  hour             INTEGER NOT NULL DEFAULT 7,
  timezone         TEXT NOT NULL DEFAULT 'America/Sao_Paulo',
  last_sent_at     TEXT,
  updated_at       TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS email_log (
  id               TEXT PRIMARY KEY,
  org_id           TEXT NOT NULL,
  sent_at          TEXT NOT NULL,
  status           TEXT NOT NULL,           -- sent | preview | failed
  provider         TEXT NOT NULL,           -- resend | preview
  recipients_json  TEXT NOT NULL,
  subject          TEXT NOT NULL,
  item_count       INTEGER NOT NULL,
  error            TEXT
);

-- Índices obrigatórios
CREATE INDEX IF NOT EXISTS idx_students_org_status        ON students (org_id, status);
CREATE INDEX IF NOT EXISTS idx_attendance_student_date    ON attendance (student_id, date);
CREATE INDEX IF NOT EXISTS idx_payments_student_status    ON payments (student_id, status);
CREATE INDEX IF NOT EXISTS idx_risk_scores_org_snapshot   ON risk_scores (org_id, snapshot_date);
CREATE INDEX IF NOT EXISTS idx_actions_org_created        ON actions (org_id, created_at);

-- Índices de apoio
CREATE INDEX IF NOT EXISTS idx_students_org_email         ON students (org_id, email);
CREATE INDEX IF NOT EXISTS idx_students_org_unit          ON students (org_id, unit_id);
CREATE INDEX IF NOT EXISTS idx_classes_org                ON classes (org_id);
CREATE INDEX IF NOT EXISTS idx_enrollments_student        ON enrollments (student_id);
CREATE INDEX IF NOT EXISTS idx_enrollments_class          ON enrollments (class_id);
CREATE INDEX IF NOT EXISTS idx_attendance_student_present ON attendance (student_id, present, date);
CREATE INDEX IF NOT EXISTS idx_assessments_student_date   ON assessments (student_id, date);
CREATE INDEX IF NOT EXISTS idx_training_plans_student      ON training_plans (student_id);
CREATE INDEX IF NOT EXISTS idx_imports_org_created        ON imports (org_id, created_at);
CREATE INDEX IF NOT EXISTS idx_actions_student_created    ON actions (student_id, created_at);
CREATE INDEX IF NOT EXISTS idx_email_log_org_sent         ON email_log (org_id, sent_at DESC);
