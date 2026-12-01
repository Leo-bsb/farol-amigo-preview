/**
 * Build da prévia estática para Cloudflare Pages / GitHub Pages.
 * Não precisa de API no ar: gera o snapshot do seed e o bundle Vite.
 *
 * Uso:
 *   npm run build:pages
 *   VITE_BASE_PATH=/ npm run build:pages
 */
import { spawnSync } from "node:child_process";

const env = {
  ...process.env,
  VITE_STATIC_DEMO: "1",
  VITE_BASE_PATH: process.env.VITE_BASE_PATH?.trim() || "/",
};

function run(args) {
  // `cmd /c` evita o shell:true deprecated do Node no Windows.
  const result =
    process.platform === "win32"
      ? spawnSync(process.env.ComSpec ?? "cmd.exe", ["/d", "/s", "/c", `npm ${args.join(" ")}`], {
          stdio: "inherit",
          env,
        })
      : spawnSync("npm", args, { stdio: "inherit", env });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

run(["run", "seed"]);
run(["run", "demo:data"]);
run(["run", "build"]);

console.log("\nPrévia estática pronta em web/dist (Cloudflare Pages).");
