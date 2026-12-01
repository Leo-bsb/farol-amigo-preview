import { randomUUID } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import type { CreateActionResponse } from "../../../shared/contracts.js";
import { getDb } from "../db/client.js";
import {
  asyncHandler,
  notFound,
  parseBody,
  queryInt,
  requireOrgId,
} from "../lib/http.js";
import { nowISO } from "../lib/format.js";
import { recomputeAll } from "../services/scoring.js";
import {
  getActionRecord,
  getQueueItem,
  latestSnapshotDate,
  listActionRecords,
} from "../services/students.js";

const router = Router();

const actionBody = z.object({
  studentId: z.string().min(1),
  kind: z.enum(["call", "email", "visit", "whatsapp"]),
  outcome: z.enum(["pending", "reached", "returned", "refused", "no_answer"]),
  note: z.string().max(500).nullable().optional(),
});

router.post(
  "/actions",
  asyncHandler(async (req, res) => {
    const orgId = requireOrgId(req);
    const body = parseBody(actionBody, req.body);
    const db = getDb();

    const student = db
      .prepare("SELECT id FROM students WHERE id = ? AND org_id = ?")
      .get(body.studentId, orgId) as unknown as { id: string } | undefined;
    if (!student) throw notFound("Aluno não encontrado");

    const snapshotDate = latestSnapshotDate(orgId, db);
    if (!snapshotDate) recomputeAll(orgId);

    const riskRow = db
      .prepare(
        "SELECT id FROM risk_scores WHERE org_id = ? AND student_id = ? ORDER BY snapshot_date DESC LIMIT 1",
      )
      .get(orgId, body.studentId) as unknown as { id: string } | undefined;

    const createdAt = nowISO();
    const actionId = `act_${randomUUID()}`;
    db.prepare(
      `INSERT INTO actions
         (id, org_id, student_id, risk_score_id, kind, outcome, note, created_by, created_at, returned_at, subject_type, subject_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'student', ?)`,
    ).run(
      actionId,
      orgId,
      body.studentId,
      riskRow?.id ?? null,
      body.kind,
      body.outcome,
      body.note ?? null,
      "Gestor demo",
      createdAt,
      body.outcome === "returned" ? createdAt : null,
      body.studentId,
    );

    const action = getActionRecord(orgId, actionId);
    const queueItem = getQueueItem(orgId, body.studentId);
    if (!action || !queueItem) throw notFound("Aluno não encontrado");

    const response: CreateActionResponse = { action, student: queueItem };
    res.json(response);
  }),
);

router.get(
  "/actions",
  asyncHandler(async (req, res) => {
    const orgId = requireOrgId(req);
    const days = queryInt(req.query.days, 30, 1, 365);
    res.json(listActionRecords(orgId, days));
  }),
);

export default router;
