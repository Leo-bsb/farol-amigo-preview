import { Router } from "express";
import { getDb } from "../db/client.js";
import { runSeed } from "../db/seed.js";
import { asyncHandler, notFound } from "../lib/http.js";

const router = Router();

router.get(
  "/health",
  asyncHandler(async (_req, res) => {
    const db = getDb();
    const orgs = db.prepare("SELECT COUNT(*) AS total FROM organizations").get() as unknown as {
      total: number;
    };
    const students = db.prepare("SELECT COUNT(*) AS total FROM students").get() as unknown as {
      total: number;
    };
    const snapshot = db
      .prepare("SELECT MAX(snapshot_date) AS date FROM risk_scores")
      .get() as unknown as { date: string | null };

    res.json({
      status: "ok",
      version: "0.1.0",
      uptimeSeconds: Math.round(process.uptime()),
      organizations: Number(orgs?.total ?? 0),
      students: Number(students?.total ?? 0),
      snapshotDate: snapshot?.date ?? null,
    });
  }),
);

router.post(
  "/admin/reseed",
  asyncHandler(async (_req, res) => {
    if (process.env.NODE_ENV === "production") {
      throw notFound("Rota não encontrada");
    }
    const summaries = runSeed({ announce: false });
    res.json({ ok: true, organizations: summaries });
  }),
);

export default router;
