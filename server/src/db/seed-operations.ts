import { getDb } from "./client.js";
import { addDays, nowISO } from "../lib/format.js";

/**
 * Dados fictícios dos módulos de operação (equipamentos, contratos e
 * recebíveis). Roda depois do seed principal e só para a academia, que é o
 * pack comercial em validação.
 */
export function seedOperations(reference: string): void {
  const db = getDb();
  const orgId = "acad-movimento";
  const createdAt = nowISO();
  const unit = "unit_acad_centro";

  const equipment = [
    {
      id: "eq_acad_esteira_1",
      name: "Esteira 1",
      category: "Cardio",
      brand: "Movement",
      model: "RT250",
      serial: "EST-001",
      criticality: "high",
      replacement: 1_800_000,
      status: "active",
    },
    {
      id: "eq_acad_esteira_2",
      name: "Esteira 2",
      category: "Cardio",
      brand: "Movement",
      model: "RT250",
      serial: "EST-002",
      criticality: "high",
      replacement: 1_800_000,
      status: "active",
    },
    {
      id: "eq_acad_esteira_3",
      name: "Esteira 3",
      category: "Cardio",
      brand: "Movement",
      model: "RT250",
      serial: "EST-003",
      criticality: "high",
      replacement: 1_800_000,
      status: "down",
    },
    {
      id: "eq_acad_leg_press",
      name: "Leg press 45",
      category: "Musculação",
      brand: "GymPro",
      model: "LP45",
      serial: "MUS-014",
      criticality: "high",
      replacement: 900_000,
      status: "active",
    },
    {
      id: "eq_acad_remada",
      name: "Remada baixa",
      category: "Musculação",
      brand: "GymPro",
      model: "RB10",
      serial: "MUS-021",
      criticality: "high",
      replacement: 600_000,
      status: "active",
    },
    {
      id: "eq_acad_bike",
      name: "Bicicleta ergométrica",
      category: "Cardio",
      brand: "MoveFit",
      model: "BK500",
      serial: "CAR-008",
      criticality: "medium",
      replacement: 700_000,
      status: "active",
    },
    {
      id: "eq_acad_eliptico",
      name: "Elíptico",
      category: "Cardio",
      brand: "MoveFit",
      model: "EL300",
      serial: "CAR-011",
      criticality: "medium",
      replacement: 800_000,
      status: "active",
    },
    {
      id: "eq_acad_smith",
      name: "Smith machine",
      category: "Musculação",
      brand: "GymPro",
      model: "SM20",
      serial: "MUS-030",
      criticality: "high",
      replacement: 1_200_000,
      status: "active",
    },
  ] as const;

  const insertEquipment = db.prepare(
    `INSERT OR IGNORE INTO equipment
       (id, org_id, unit_id, name, category, brand, model, serial, purchased_at, warranty_until,
        supplier, criticality, replacement_value_cents, status, usage_hours, usage_updated_at,
        qr_token, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );

  for (const item of equipment) {
    const purchased = addDays(reference, -420);
    const warranty = item.id === "eq_acad_eliptico" ? addDays(reference, 20) : addDays(reference, 220);
    insertEquipment.run(
      item.id,
      orgId,
      unit,
      item.name,
      item.category,
      item.brand,
      item.model,
      item.serial,
      purchased,
      warranty,
      "Fornecedor Movimento",
      item.criticality,
      item.replacement,
      item.status,
      null,
      null,
      `qr_${item.id}`,
      createdAt,
      item.id === "eq_acad_esteira_3" ? addDays(reference, -3) : createdAt,
    );
  }

  const insertPlan = db.prepare(
    `INSERT OR IGNORE INTO maintenance_plans
       (id, org_id, equipment_id, interval_days, interval_usage_hours, checklist_json,
        responsible, last_done_at, next_due_at, active, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
  );

  const plans = [
    { id: "mp_esteira_1", eq: "eq_acad_esteira_1", interval: 90, last: addDays(reference, -102), next: addDays(reference, -12) },
    { id: "mp_esteira_2", eq: "eq_acad_esteira_2", interval: 90, last: addDays(reference, -70), next: addDays(reference, 20) },
    { id: "mp_esteira_3", eq: "eq_acad_esteira_3", interval: 90, last: addDays(reference, -80), next: addDays(reference, 10) },
    { id: "mp_leg_press", eq: "eq_acad_leg_press", interval: 120, last: addDays(reference, -115), next: addDays(reference, 5) },
    { id: "mp_bike", eq: "eq_acad_bike", interval: 90, last: addDays(reference, -60), next: addDays(reference, 30) },
    { id: "mp_eliptico", eq: "eq_acad_eliptico", interval: 90, last: addDays(reference, -80), next: addDays(reference, 10) },
    { id: "mp_smith", eq: "eq_acad_smith", interval: 120, last: addDays(reference, -100), next: addDays(reference, 20) },
  ];

  for (const plan of plans) {
    insertPlan.run(
      plan.id,
      orgId,
      plan.eq,
      plan.interval,
      null,
      JSON.stringify(["Fixação", "Ruído", "Lubrificação", "Segurança"]),
      "João (manutenção)",
      plan.last,
      plan.next,
      createdAt,
      createdAt,
    );
  }

  const insertEvent = db.prepare(
    `INSERT OR IGNORE INTO maintenance_events
       (id, org_id, equipment_id, kind, status, scheduled_at, started_at, finished_at,
        cost_cents, supplier, notes, source, created_at)
     VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, 'seed', ?)`,
  );

  const events = [
    { id: "me_bike_1", eq: "eq_acad_bike", kind: "corrective", started: addDays(reference, -80), cost: 45000 },
    { id: "me_bike_2", eq: "eq_acad_bike", kind: "corrective", started: addDays(reference, -52), cost: 52000 },
    { id: "me_bike_3", eq: "eq_acad_bike", kind: "corrective", started: addDays(reference, -18), cost: 61000 },
    { id: "me_smith_1", eq: "eq_acad_smith", kind: "corrective", started: addDays(reference, -95), cost: 90000 },
    { id: "me_smith_2", eq: "eq_acad_smith", kind: "corrective", started: addDays(reference, -55), cost: 110000 },
    { id: "me_smith_3", eq: "eq_acad_smith", kind: "corrective", started: addDays(reference, -15), cost: 130000 },
  ] as const;

  for (const event of events) {
    insertEvent.run(
      event.id,
      orgId,
      event.eq,
      event.kind,
      "done",
      event.started,
      event.started,
      event.cost,
      "Fornecedor Movimento",
      "Manutenção corretiva registrada no seed.",
      createdAt,
    );
  }

  db.prepare(
    `INSERT OR IGNORE INTO equipment_incidents
       (id, org_id, equipment_id, reported_at, reported_by, description, severity, status, resolved_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'open', NULL)`,
  ).run(
    "inc_esteira_3",
    orgId,
    "eq_acad_esteira_3",
    addDays(reference, -3),
    "Recepção",
    "Esteira para de forma abrupta ao aumentar a velocidade.",
    "high",
  );

  const insertContract = db.prepare(
    `INSERT OR IGNORE INTO supplier_contracts
       (id, org_id, unit_id, supplier, category, monthly_value_cents, started_at, ends_at,
        auto_renew, notice_days, next_adjustment_at, adjustment_index, document_url, status,
        created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)`,
  );

  const contracts = [
    {
      id: "ctr_manutencao",
      supplier: "Fornecedor Movimento",
      category: "Manutenção",
      value: 120000,
      start: addDays(reference, -700),
      end: addDays(reference, 18),
      auto: 1,
      notice: 30,
      adjust: addDays(reference, 18),
      index: "IPCA",
      status: "active",
    },
    {
      id: "ctr_software",
      supplier: "Sistema Gestão Fit",
      category: "Software",
      value: 45000,
      start: addDays(reference, -400),
      end: addDays(reference, 200),
      auto: 1,
      notice: 30,
      adjust: addDays(reference, 25),
      index: "IPCA",
      status: "active",
    },
    {
      id: "ctr_aluguel",
      supplier: "Imobiliária Centro",
      category: "Aluguel",
      value: 800000,
      start: addDays(reference, -900),
      end: addDays(reference, 360),
      auto: 0,
      notice: 90,
      adjust: addDays(reference, 120),
      index: "IGP-M",
      status: "active",
    },
    {
      id: "ctr_limpeza",
      supplier: "Limpa Mais",
      category: "Limpeza",
      value: 220000,
      start: addDays(reference, -500),
      end: addDays(reference, 400),
      auto: 1,
      notice: 30,
      adjust: addDays(reference, 90),
      index: "IPCA",
      status: "active",
    },
    {
      id: "ctr_energia",
      supplier: "Energia Sul",
      category: "Energia",
      value: 350000,
      start: addDays(reference, -800),
      end: addDays(reference, -10),
      auto: 0,
      notice: 30,
      adjust: addDays(reference, 200),
      index: "ANELL",
      status: "active",
    },
  ] as const;

  for (const contract of contracts) {
    insertContract.run(
      contract.id,
      orgId,
      unit,
      contract.supplier,
      contract.category,
      contract.value,
      contract.start,
      contract.end,
      contract.auto,
      contract.notice,
      contract.adjust,
      contract.index,
      contract.status,
      createdAt,
      createdAt,
    );
  }

  const students = db
    .prepare(
      "SELECT id, plan_name, plan_value_cents, joined_at FROM students WHERE org_id = ? AND status = 'active' ORDER BY id ASC LIMIT 6",
    )
    .all(orgId) as unknown as {
    id: string;
    plan_name: string;
    plan_value_cents: number;
    joined_at: string;
  }[];

  const insertStudentContract = db.prepare(
    `INSERT OR IGNORE INTO student_contracts
       (id, org_id, student_id, plan_name, monthly_value_cents, started_at, ends_at,
        billing_method, card_status, card_expiry, next_adjustment_at, adjustment_index,
        status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
  );

  students.forEach((student, index) => {
    const endsAt = index === 0 ? addDays(reference, 12) : addDays(reference, 300);
    const nextAdjustment = index === 1 ? addDays(reference, -5) : addDays(reference, 180);
    insertStudentContract.run(
      `sc_${student.id}`,
      orgId,
      student.id,
      student.plan_name,
      student.plan_value_cents,
      student.joined_at,
      endsAt,
      "card",
      index === 2 ? "failed" : "active",
      index === 2 ? addDays(reference, 20) : addDays(reference, 500),
      nextAdjustment,
      "IPCA",
      createdAt,
      createdAt,
    );
  });

  const openPayments = db
    .prepare(
      "SELECT id, student_id, amount_cents FROM payments WHERE student_id IN (SELECT id FROM students WHERE org_id = ?) AND paid_at IS NULL ORDER BY due_date ASC LIMIT 2",
    )
    .all(orgId) as unknown as { id: string; student_id: string; amount_cents: number }[];

  const insertAttempt = db.prepare(
    `INSERT OR IGNORE INTO payment_attempts
       (id, org_id, payment_id, attempted_at, result, reason, external_id)
     VALUES (?, ?, ?, ?, ?, ?, NULL)`,
  );

  openPayments.forEach((payment, index) => {
    insertAttempt.run(
      `pa_${payment.id}`,
      orgId,
      payment.id,
      addDays(reference, -index),
      index === 0 ? "failed" : "chargeback",
      index === 0 ? "Cartão recusado" : "Contestação do titular",
    );
  });
}
