import { loadEnvFile } from "./lib/load-env.js";

loadEnvFile();

import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import cors from "cors";
import compression from "compression";
import express, { type ErrorRequestHandler } from "express";
import { migrate } from "./db/client.js";
import { ApiError, demoAuth } from "./lib/http.js";
import { rateLimit } from "./lib/rate-limit.js";
import actionsRouter from "./routes/actions.js";
import adminRouter from "./routes/admin.js";
import analyticsRouter from "./routes/analytics.js";
import authRouter from "./routes/auth.js";
import billingRouter from "./routes/billing.js";
import dashboardRouter from "./routes/dashboard.js";
import emailsRouter from "./routes/emails.js";
import financeRouter from "./routes/finance.js";
import importRouter from "./routes/import.js";
import outreachRouter from "./routes/outreach.js";
import problemsRouter from "./routes/problems.js";
import settingsRouter from "./routes/settings.js";
import studentsRouter from "./routes/students.js";
import trainingRouter from "./routes/training.js";
import webhooksRouter from "./routes/webhooks.js";
import { startScheduler } from "./services/scheduler.js";

const here = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(here, "../..");
const distDir = join(projectRoot, "web", "dist");

migrate();

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(compression());

function allowedOrigins(): string[] | true {
  const raw = process.env.CORS_ORIGIN?.trim();
  if (!raw) return process.env.NODE_ENV === "production" ? [] : true;
  return raw
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
}

const origins = allowedOrigins();
app.use(
  cors({
    origin(origin, callback) {
      // Requests sem Origin (curl, health check, server-to-server) passam.
      if (!origin || origins === true || origins.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(null, false);
    },
  }),
);

app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Permissions-Policy", "geolocation=(), microphone=(), camera=()");
  next();
});

app.use(express.json({ limit: "12mb" }));
app.use("/api", rateLimit({ windowMs: 60_000, max: 600, keyPrefix: "api" }));
app.use("/api/auth", rateLimit({ windowMs: 60_000, max: 30, keyPrefix: "auth" }));

app.use("/api", (req, res, next) => {
  if (
    req.path.startsWith("/auth") ||
    req.path === "/health" ||
    req.path.startsWith("/webhooks")
  ) {
    next();
    return;
  }
  demoAuth(req, res, next);
});

app.use(
  "/api",
  authRouter,
  dashboardRouter,
  studentsRouter,
  outreachRouter,
  problemsRouter,
  actionsRouter,
  analyticsRouter,
  trainingRouter,
  financeRouter,
  billingRouter,
  webhooksRouter,
  settingsRouter,
  importRouter,
  adminRouter,
  emailsRouter,
);

app.use("/api", (_req, res) => {
  res.status(404).json({ error: "not_found", message: "Rota não encontrada", details: null });
});

if (existsSync(distDir)) {
  app.use(
    express.static(distDir, {
      setHeaders: (res, filePath) => {
        const normalized = filePath.replace(/\\/g, "/");
        if (normalized.includes("/assets/")) {
          res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
        } else if (normalized.endsWith("index.html")) {
          res.setHeader("Cache-Control", "no-cache");
        }
      },
    }),
  );
  app.get(/^\/(?!api(?:\/|$)).*/, (_req, res) => {
    res.setHeader("Cache-Control", "no-cache");
    res.sendFile(join(distDir, "index.html"));
  });
} else {
  app.get("/", (_req, res) => {
    res.json({
      name: "Farol Amigo",
      status: "ok",
      message:
        "API disponível em /api. Rode `npm run build` para servir a interface ou `npm run dev` para o Vite em http://localhost:5173.",
      health: "/api/health",
      docs: ["/api/auth/orgs", "/api/dashboard", "/api/risk/queue"],
    });
  });
}

const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error instanceof ApiError) {
    res.status(error.status).json({
      error: error.code,
      message: error.message,
      details: error.details ?? null,
    });
    return;
  }

  const status = (error as { status?: number }).status;
  if (typeof status === "number" && status >= 400 && status < 500) {
    res.status(status).json({
      error: "bad_request",
      message: (error as Error).message || "Requisição inválida",
      details: null,
    });
    return;
  }

  console.error(error);
  res.status(500).json({
    error: "internal_error",
    message: "Erro interno do servidor",
    details: null,
  });
};

app.use(errorHandler);

const port = Number(process.env.PORT ?? 3333);
app.listen(port, () => {
  console.log(`Farol Amigo API em http://localhost:${port}/api`);
  startScheduler();
});

export default app;
