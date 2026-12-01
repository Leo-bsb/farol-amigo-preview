-- Farol Amigo — schema portátil (TEXT/INTEGER), idempotente.
-- Booleanos gravados como 0/1; datas como ISO (YYYY-MM-DD ou ISO completo).

CREATE TABLE IF NOT EXISTS organizations (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  segment     TEXT NOT NULL CHECK (segment IN ('academia', 'escola')),
  city        TEXT NOT NULL,
  plan        TEXT NOT NULL,
  /** Override JSON de módulos habilitados; null usa o plano. */
  modules_json TEXT,
  billing_status TEXT NOT NULL DEFAULT 'trial',
  asaas_customer_id TEXT,
  asaas_subscription_id TEXT,
  billing_checkout_url TEXT,
  trial_ends_at TEXT,
  billing_started_at TEXT,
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
  org_id        TEXT REFERENCES organizations(id),
  student_id    TEXT NOT NULL REFERENCES students(id),
  due_date      TEXT NOT NULL,
  paid_at       TEXT,
  amount_cents  INTEGER NOT NULL,
  status        TEXT NOT NULL CHECK (status IN ('paid', 'late', 'open')),
  method        TEXT,
  external_id   TEXT,
  source        TEXT NOT NULL DEFAULT 'seed'
);

CREATE TABLE IF NOT EXISTS payment_attempts (
  id           TEXT PRIMARY KEY,
  org_id       TEXT NOT NULL REFERENCES organizations(id),
  payment_id   TEXT NOT NULL REFERENCES payments(id),
  attempted_at TEXT NOT NULL,
  result       TEXT NOT NULL CHECK (result IN ('success', 'failed', 'chargeback')),
  reason       TEXT,
  external_id  TEXT
);

CREATE TABLE IF NOT EXISTS assessments (
  id          TEXT PRIMARY KEY,
  org_id      TEXT REFERENCES organizations(id),
  student_id  TEXT NOT NULL REFERENCES students(id),
  date        TEXT NOT NULL,
  type        TEXT NOT NULL,
  professional TEXT,
  next_due_at TEXT,
  source      TEXT NOT NULL DEFAULT 'seed',
  external_id TEXT
);

-- Plano de treino: o Farol não prescreve série; só lê status/data para antecipar
-- aluno sem acompanhamento.
CREATE TABLE IF NOT EXISTS training_plans (
  id          TEXT PRIMARY KEY,
  org_id      TEXT REFERENCES organizations(id),
  student_id  TEXT NOT NULL REFERENCES students(id),
  updated_at  TEXT NOT NULL,
  status      TEXT NOT NULL CHECK (status IN ('active', 'stale')),
  instructor  TEXT NOT NULL,
  started_at  TEXT,
  next_review_at TEXT,
  prescribed_sessions_per_week INTEGER,
  source      TEXT NOT NULL DEFAULT 'seed',
  external_id TEXT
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
  returned_at      TEXT,
  subject_type     TEXT NOT NULL DEFAULT 'student',
  subject_id       TEXT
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

-- Fila de espera por turma (ocupação).
CREATE TABLE IF NOT EXISTS class_waitlist (
  id         TEXT PRIMARY KEY,
  org_id     TEXT NOT NULL REFERENCES organizations(id),
  class_id   TEXT NOT NULL REFERENCES classes(id),
  student_id TEXT NOT NULL REFERENCES students(id),
  created_at TEXT NOT NULL,
  status     TEXT NOT NULL DEFAULT 'waiting',
  UNIQUE (class_id, student_id)
);

-- Equipamentos e manutenção preventiva/corretiva.
CREATE TABLE IF NOT EXISTS equipment (
  id                    TEXT PRIMARY KEY,
  org_id                TEXT NOT NULL REFERENCES organizations(id),
  unit_id               TEXT NOT NULL REFERENCES units(id),
  name                  TEXT NOT NULL,
  category              TEXT NOT NULL,
  brand                 TEXT,
  model                 TEXT,
  serial                TEXT,
  purchased_at          TEXT,
  warranty_until        TEXT,
  supplier              TEXT,
  criticality           TEXT NOT NULL CHECK (criticality IN ('low', 'medium', 'high')),
  replacement_value_cents INTEGER NOT NULL DEFAULT 0,
  status                TEXT NOT NULL CHECK (status IN ('active', 'maintenance', 'down', 'retired')),
  usage_hours           REAL,
  usage_updated_at      TEXT,
  qr_token              TEXT NOT NULL UNIQUE,
  created_at            TEXT NOT NULL,
  updated_at            TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS maintenance_plans (
  id                    TEXT PRIMARY KEY,
  org_id                TEXT NOT NULL REFERENCES organizations(id),
  equipment_id          TEXT NOT NULL REFERENCES equipment(id),
  interval_days         INTEGER,
  interval_usage_hours  INTEGER,
  checklist_json        TEXT,
  responsible           TEXT,
  last_done_at          TEXT,
  next_due_at           TEXT,
  active                INTEGER NOT NULL DEFAULT 1,
  created_at            TEXT NOT NULL,
  updated_at            TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS maintenance_events (
  id            TEXT PRIMARY KEY,
  org_id        TEXT NOT NULL REFERENCES organizations(id),
  equipment_id  TEXT NOT NULL REFERENCES equipment(id),
  kind          TEXT NOT NULL CHECK (kind IN ('preventive', 'corrective', 'inspection')),
  status        TEXT NOT NULL CHECK (status IN ('scheduled', 'in_progress', 'done', 'cancelled')),
  scheduled_at  TEXT,
  started_at    TEXT,
  finished_at   TEXT,
  cost_cents    INTEGER NOT NULL DEFAULT 0,
  supplier      TEXT,
  notes         TEXT,
  source        TEXT NOT NULL DEFAULT 'manual',
  created_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS equipment_incidents (
  id           TEXT PRIMARY KEY,
  org_id       TEXT NOT NULL REFERENCES organizations(id),
  equipment_id TEXT NOT NULL REFERENCES equipment(id),
  reported_at  TEXT NOT NULL,
  reported_by  TEXT,
  description  TEXT NOT NULL,
  severity     TEXT NOT NULL CHECK (severity IN ('low', 'medium', 'high')),
  status       TEXT NOT NULL CHECK (status IN ('open', 'resolved')),
  resolved_at  TEXT
);

-- Contratos com fornecedores: prevenção de custo, não gestão jurídica.
CREATE TABLE IF NOT EXISTS supplier_contracts (
  id                  TEXT PRIMARY KEY,
  org_id              TEXT NOT NULL REFERENCES organizations(id),
  unit_id             TEXT REFERENCES units(id),
  supplier            TEXT NOT NULL,
  category            TEXT NOT NULL,
  monthly_value_cents INTEGER NOT NULL,
  started_at          TEXT,
  ends_at             TEXT,
  auto_renew          INTEGER NOT NULL DEFAULT 0,
  notice_days         INTEGER NOT NULL DEFAULT 30,
  next_adjustment_at  TEXT,
  adjustment_index    TEXT,
  document_url        TEXT,
  status              TEXT NOT NULL DEFAULT 'active'
                      CHECK (status IN ('active', 'expiring', 'cancelled', 'expired')),
  created_at          TEXT NOT NULL,
  updated_at          TEXT NOT NULL
);

-- Contratos do aluno: anual, reajuste e cartão.
CREATE TABLE IF NOT EXISTS student_contracts (
  id                   TEXT PRIMARY KEY,
  org_id               TEXT NOT NULL REFERENCES organizations(id),
  student_id           TEXT NOT NULL REFERENCES students(id),
  plan_name            TEXT NOT NULL,
  monthly_value_cents  INTEGER NOT NULL,
  started_at           TEXT NOT NULL,
  ends_at              TEXT,
  billing_method       TEXT,
  card_status          TEXT,
  card_expiry          TEXT,
  next_adjustment_at   TEXT,
  adjustment_index     TEXT,
  status               TEXT NOT NULL DEFAULT 'active'
                       CHECK (status IN ('active', 'cancelled', 'expired')),
  created_at           TEXT NOT NULL,
  updated_at           TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS renegotiations (
  id                    TEXT PRIMARY KEY,
  org_id                TEXT NOT NULL REFERENCES organizations(id),
  student_id            TEXT NOT NULL REFERENCES students(id),
  original_amount_cents INTEGER NOT NULL,
  agreed_amount_cents   INTEGER NOT NULL,
  installments          INTEGER NOT NULL,
  first_due_date        TEXT NOT NULL,
  status                TEXT NOT NULL CHECK (status IN ('active', 'broken', 'completed')),
  created_at            TEXT NOT NULL,
  updated_at            TEXT NOT NULL
);

-- Estado persistido do problema (resolvido/descartado/em andamento).
CREATE TABLE IF NOT EXISTS problem_states (
  id           TEXT PRIMARY KEY,
  org_id       TEXT NOT NULL REFERENCES organizations(id),
  domain       TEXT NOT NULL,
  subject_type TEXT NOT NULL,
  subject_id   TEXT NOT NULL,
  code         TEXT NOT NULL,
  status       TEXT NOT NULL CHECK (status IN ('open', 'monitoring', 'in_progress', 'resolved', 'dismissed')),
  owner        TEXT,
  due_at       TEXT,
  note         TEXT,
  updated_at   TEXT NOT NULL,
  UNIQUE (org_id, domain, subject_type, subject_id, code)
);

-- Webhooks de cobrança (Asaas) com idempotência por evento externo.
CREATE TABLE IF NOT EXISTS billing_events (
  id           TEXT PRIMARY KEY,
  org_id       TEXT NOT NULL REFERENCES organizations(id),
  provider     TEXT NOT NULL DEFAULT 'asaas',
  event_type   TEXT NOT NULL,
  external_id  TEXT NOT NULL UNIQUE,
  status       TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  received_at  TEXT NOT NULL,
  processed_at TEXT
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
CREATE INDEX IF NOT EXISTS idx_assessments_org_student    ON assessments (org_id, student_id, date DESC);
CREATE INDEX IF NOT EXISTS idx_training_org_student       ON training_plans (org_id, student_id);
CREATE INDEX IF NOT EXISTS idx_payments_org_due           ON payments (org_id, due_date);
CREATE INDEX IF NOT EXISTS idx_equipment_org_status       ON equipment (org_id, status);
CREATE INDEX IF NOT EXISTS idx_maintenance_org_next       ON maintenance_plans (org_id, active, next_due_at);
CREATE INDEX IF NOT EXISTS idx_contracts_org_end          ON supplier_contracts (org_id, status, ends_at);
CREATE INDEX IF NOT EXISTS idx_student_contracts_org      ON student_contracts (org_id, status, ends_at);
CREATE INDEX IF NOT EXISTS idx_problem_states_lookup      ON problem_states (org_id, domain, status);
CREATE INDEX IF NOT EXISTS idx_billing_events_org         ON billing_events (org_id, received_at DESC);
CREATE INDEX IF NOT EXISTS idx_waitlist_class             ON class_waitlist (class_id, status);
