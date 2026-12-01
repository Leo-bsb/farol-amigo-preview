/**
 * Gera a abordagem piloto para uma academia.
 *
 * Exemplo:
 *   npm run pilot:message -- --academy "Academia Movimento" --contact Marina \
 *     --city Curitiba --students 400 --ticket 149.90 --churn 4
 */

import { buildPilotKit } from "../src/services/pilot-message.js";

interface Args {
  academy?: string;
  contact?: string;
  city?: string;
  students?: number;
  ticket?: number;
  churn?: number;
  plan?: number;
}

function parseArgs(argv: string[]): Args {
  const args: Args = {};
  for (let index = 0; index < argv.length; index += 1) {
    const key = argv[index];
    const value = argv[index + 1];
    if (!key?.startsWith("--")) continue;
    index += 1;
    switch (key) {
      case "--academy":
        args.academy = value;
        break;
      case "--contact":
        args.contact = value;
        break;
      case "--city":
        args.city = value;
        break;
      case "--students":
        args.students = Number(value);
        break;
      case "--ticket":
        args.ticket = Number(value);
        break;
      case "--churn":
        args.churn = Number(value);
        break;
      case "--plan":
        args.plan = Number(value);
        break;
      default:
        break;
    }
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));
if (!args.academy) {
  console.error(
    [
      "Uso:",
      '  npm run pilot:message -- --academy "Academia Movimento" --contact Marina \\',
      '    --city Curitiba --students 400 --ticket 149.90 --churn 4',
      "",
      "Opcionais: --plan 297 (mensalidade do Farol usada no payback).",
    ].join("\n"),
  );
  process.exitCode = 1;
} else {
  const kit = buildPilotKit({
    academy: args.academy,
    contact: args.contact ?? "",
    city: args.city,
    students: args.students ?? 300,
    ticketCents: Math.round((args.ticket ?? 149) * 100),
    churnPct: args.churn ?? 4,
    planCents: Math.round((args.plan ?? 297) * 100),
  });

  console.log("\n=== LEITURA COMERCIAL ===");
  console.log(kit.oneLiner);
  console.log(
    `Alunos perdidos/mês: ${kit.metrics.lostStudents.toLocaleString("pt-BR", {
      maximumFractionDigits: 1,
    })}`,
  );
  console.log(
    `Receita perdida/mês: ${(kit.metrics.lostRevenueCents / 100).toLocaleString("pt-BR", {
      style: "currency",
      currency: "BRL",
    })}`,
  );
  console.log(
    `Payback: ${kit.metrics.studentsToPay} aluno(s) recuperado(s) · 1 aluno cobre ${kit.metrics.coveragePct}% do plano`,
  );

  console.log("\n=== WHATSAPP (primeiro contato) ===");
  console.log(kit.whatsapp);

  console.log("\n=== WHATSAPP (follow-up D+3) ===");
  console.log(kit.followUp);

  console.log("\n=== E-MAIL ===");
  console.log(`Assunto: ${kit.emailSubject}\n`);
  console.log(kit.emailBody);
  console.log("");
}
