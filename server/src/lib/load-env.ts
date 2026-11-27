/**
 * Carrega `.env` da raiz do projeto, sem dependências.
 *
 * Regras:
 * - nunca sobrescreve variáveis já definidas no ambiente;
 * - ignora linhas vazias e comentários;
 * - remove aspas simples/duplas do valor;
 * - falha silenciosamente se o arquivo não existir (o app funciona sem ele).
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

let loaded = false;

export function loadEnvFile(file = ".env"): void {
  if (loaded) return;
  loaded = true;

  const path = resolve(process.cwd(), file);
  if (!existsSync(path)) return;

  let content: string;
  try {
    content = readFileSync(path, "utf8");
  } catch {
    return;
  }

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;

    const separator = line.indexOf("=");
    if (separator <= 0) continue;

    const key = line.slice(0, separator).trim();
    if (!/^[A-Z0-9_]+$/i.test(key)) continue;
    if (process.env[key] !== undefined) continue;

    let value = line.slice(separator + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    process.env[key] = value;
  }
}
