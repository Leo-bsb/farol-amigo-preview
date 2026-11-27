# HANDOFF — Backend / Dados (Dara)

Escopo entregue: **todo o `server/src/**`** + banco gerado em `server/data/`.
Nada fora de `server/` foi alterado. Contrato lido de `shared/contracts.ts` e `docs/API.md`;
nenhuma divergência de shape foi encontrada nos testes.

## Como rodar

```bash
npm run seed                              # recria o banco do zero (resetDb + migrate + seed)
npm start                                 # API em http://localhost:3333 (PORT opcional)
npx tsc -p tsconfig.server.json --noEmit  # typecheck só do servidor
npx tsx server/src/services/scoring.ts acad-movimento  # recalcula scores de uma org
```

O seed apaga/recria as tabelas via `resetDb()`. Para um reset físico:

```powershell
Remove-Item server/data/farol.db* -Force
npm run seed
```

`SEED=20261126` é o padrão; `SEED_DATE=AAAA-MM-DD` permite fixar a data de referência
(o padrão é o dia corrente, para o demo não envelhecer). O PRNG é resetado no início de
cada `runSeed`, então reseeds sucessivos (inclusive via `/admin/reseed`) geram os mesmos dados.

## Entregue

- **Schema** `db/schema.sql`: 12 tabelas, índices obrigatórios + índices de apoio, DDL idempotente.
- **Conexão** `db/client.ts`: singleton `node:sqlite`, WAL, `foreign_keys`, cache/mmap, `migrate()`,
  `resetDb()`, `inTransaction()` com `BEGIN/COMMIT/ROLLBACK` manual.
- **Seed** `db/seed.ts` + `db/seed-config.ts`: determinístico (mulberry32 + faker pt_BR seedado),
  2 organizações, 28/24 turmas, 780/520 ativos, 180 cancelados por org, 180 dias de histórico,
  ~80 mil presenças, 6 parcelas por aluno, avaliações esparsas, 90 ações/org e 1 import/org.
  Todos os inserts em massa rodam em uma única transação, com prepared statements reutilizados.
- **Motor de risco** `services/scoring.ts`: os 6 sinais exatos do `ARCHITECTURE.md`,
  combo ×1.15, bandas por settings, `valueAtRiskCents`, roteiro pelo motivo dominante e
  snapshot diário em `risk_scores` (upsert por `id`, preservando vínculo das ações).
- **Leitura de fila/aluno** `services/students.ts` (arquivo extra, camada de mapeamento):
  `QueueItem`, `StudentDetail`, timeline, série de 12 semanas, último contato.
- **Analytics** `services/analytics.ts`: dashboard, mapa, recuperação, churn, ocupação por slot.
- **Rotas** `routes/*`: auth, dashboard, students/risk, actions, analytics, settings, import, admin.
- **Bootstrap** `index.ts`: CORS, JSON 12mb, auth demo, estático `web/dist` + fallback SPA,
  JSON de instrução quando não há build, handler de erro central.

## Números do seed final

| Org | Ativos | High | Mid | Churn 30d | Valor em risco | Ações |
|---|---:|---:|---:|---:|---:|---:|
| Academia Movimento | 780 | 46 | 51 | 6,2% | R$ 35.236,00 | 90 |
| Idiomas Horizonte | 520 | 32 | 46 | 4,3% | R$ 21.981,20 | 90 |

- 180 cancelados por org; 50/22 deles nos últimos 30 dias (churn corrente dentro do alvo).
- Presença média: 2,48 visitas/semana (academia) e 2,01 (escola).
- Pagamentos por aluno: ~87,5% em dia, ~8,0% com 1 atraso, ~4,6% com 2+.
- Ações: 50 call / 25 email / 15 visit; 23 `returned` (25,6%).
- Seed < 25 s: **~5 s** de geração (7,2 s incluindo boot do `tsx`).

## Performance (medida local)

Dashboard aquecido: **média 30–36 ms / máx 106 ms** em 10 chamadas; primeira requisição
logo após o boot: **~49 ms**. Todos abaixo de 150 ms. (Medições feitas com
`Measure-Command`/`curl.exe`; houve um pico isolado sob build paralelo de outro agente,
por isso o HANDOFF registra as rodadas limpas.)

## Decisões de modelagem / implementação

1. **Data de referência = hoje.** `SEED=20261126` controla PRNG e faker; a data âncora é o dia
   corrente (ou `SEED_DATE`). Assim o demo continua com “últimos 30 dias” reais em qualquer dia.
2. **Snapshot diário por upsert.** O `id` do score é `risk_<student>_<data>`; recalcular atualiza
   a linha em vez de apagar. `actions.risk_score_id` usa `ON DELETE SET NULL`, então um reseed
   de pesos/score não quebra o histórico. Scores de alunos que saíram de `active` são removidos
   do snapshot do dia.
3. **Pesos customizados escalam os sinais proporcionais.** Ex.: 1 parcela vencida vale
   `weight.payment * 10/15` (com o peso padrão 15 dá exatamente os 10 pontos da regra).
   O combo dispara com `payment >= 10` e `drop > 0.4`; quando dispara, “combo” vira o motivo
   dominante e usa o roteiro de combo.
4. **Seed com coortes.** High/mid são escolhidos entre alunos com ≥120 dias de casa; a queda
   de frequência é gerada nas 4 semanas antes do último acesso/cancelamento. A capacidade das
   turmas é ajustada depois das matrículas para ~86% de ocupação.
5. **Import `lastVisitAt` vira presença.** O schema documentado não tem `last_visit_at` em
   `students`; para afetar recência, o commit insere uma linha `attendance` (`present=1`) na
   data informada, usando a primeira turma da org como referência.
6. **Import de aluno novo** entra na primeira unidade por ordem alfabética, com
   `plan_name` do CSV ou `"Importado"` e valor 0 quando ausente. Linha sem nome/e-mail é
   `skipped` com warning.
7. **Auth demo** valida `Bearer demo:<orgId>` contra `organizations` em toda rota `/api`,
   exceto `/auth/*` e `/health`. Nenhum `orgId` de corpo é aceito.
8. **CSV** parser próprio com detecção de `,`/`;` pelo cabeçalho, BOM, CRLF, aspas e `""`;
   aliases sem acento/caixa; datas `DD/MM/AAAA`, `AAAA-MM-DD`, `DD-MM-AAAA`; valores
   `149`, `149,90`, `R$ 149,90`, `1.149,90`.
9. **Static** só é montado se `web/dist` existir no boot; fallback devolve `index.html` para
   rotas que não começam com `/api`.

## Verificação executada

- `npm run seed` do zero, apagando o `.db`: OK, tabela de resumo impressa em ~5 s.
- `npx tsc -p tsconfig.server.json --noEmit`: exit 0.
- Teste de API com PowerShell (todos os 14 endpoints do aceite + buscas/paginação/CSV/erros):
  **todos passaram**, incluindo `POST /actions` retornando `CreateActionResponse` com
  `student.lastAction` atualizado, `PUT /settings/weights` recalculando scores e
  `POST /import/preview` com `docs/exemplos/alunos-exemplo.csv`.
- Shape check programático: 31 objetos conferidos contra `shared/contracts.ts`,
  sem campo faltando ou sobrando.
- Multi-tenancy: aluno da academia via token da escola → 404; listas e dashboard isolados.
- `POST /admin/reseed` (NODE_ENV=development): OK; banco volta ao estado do seed.
- Erros: 401 sem token, 400 corpo inválido, 404 recurso, 422 soma de pesos ≠ 100 /
  combo fora de 1..1,5 / `high <= mid`.

> Observação: durante a verificação a porta 3333 estava ocupada por um mock de outro agente
> do time. O servidor foi testado com `PORT=3344`; o default do código continua **3333**.

## Pendências / riscos

- Nenhum bloqueio funcional conhecido.
- O `npm run typecheck` completo também compila `web/`; a parte do servidor está limpa.
  Se o front estiver em edição paralela, rode apenas `tsc -p tsconfig.server.json`.
- O churn mensal da série histórica fica entre ~3% e ~5,5% porque o seed tem 180 cancelados
  em 180 dias; o churn corrente de 30 dias (6,2% academia / 4,3% escola) é o que atende ao alvo.
- `GET /api/health` e `POST /api/admin/reseed` não têm shape em `contracts.ts`; retornam JSON
  operacional (`status`, contagens, `snapshotDate` / `{ ok, organizations }`). Não são usados
  pelo front.

---

# E-mail de segunda (entrega 2026-11-26)

O produto agora manda o e-mail semanal de verdade: segunda às 07:00 em
`America/Sao_Paulo`, com os 5 primeiros alunos da fila diversificada do dashboard.
Sem `RESEND_API_KEY`, o disparo é gravado em `server/data/outbox/` (modo prévia) — a
demonstração funciona sem conta paga.

## Arquivos desta entrega

| Arquivo | Papel |
|---|---|
| `server/src/db/schema.sql` | tabelas `email_settings` e `email_log` + índice `(org_id, sent_at DESC)` |
| `server/src/db/client.ts` | `email_log`/`email_settings` no `resetDb()` |
| `server/src/db/seed-config.ts` | destinatários fictícios por organização |
| `server/src/db/seed.ts` | settings padrão (habilitado, segunda 07:00, São Paulo) |
| `server/src/lib/timezone.ts` | partes locais e hora de parede → UTC via `Intl`, sem dependência |
| `server/src/services/email.ts` | digest, template, provider, outbox, log, preferências |
| `server/src/services/scheduler.ts` | tick de 60 s, guardas de reentrância/dia/minuto, log de boot |
| `server/src/routes/emails.ts` | os 5 endpoints de `docs/API.md` |
| `server/src/index.ts` | router montado + agendador iniciado no `listen` |
| `server/scripts/test-scheduler.ts` | prova as guardas do agendador em banco temporário |

Nada em `web/**`, `shared/contracts.ts`, `docs/API.md` ou `docs/DESIGN.md` foi alterado.
`.gitignore` ganhou `server/data/outbox/`.

## Comandos

```bash
npm run seed                                      # recria o banco e as preferências de e-mail
PORT=3355 npm start                               # API em 3355, agendador ligado
BASE_URL=http://localhost:3355 npm run qa         # smoke 26/26
npx tsx server/scripts/test-scheduler.ts          # guardas de duplo disparo
npx tsc -p tsconfig.server.json --noEmit          # typecheck só do servidor
```

No PowerShell:

```powershell
$env:PORT="3355"; npm start
$env:BASE_URL="http://localhost:3355"; npm run qa
```

Variáveis de ambiente:

| Variável | Padrão | Efeito |
|---|---|---|
| `PORT` | `3333` | porta da API |
| `APP_URL` | `http://localhost:3333` | base dos links do e-mail (`/app`, `/app/ajustes`) |
| `EMAIL_FROM` | `Farol Amigo <farol@farolamigo.com.br>` | remetente no Resend |
| `RESEND_API_KEY` | — | presente = provider `resend`; ausente = modo prévia em disco |
| `SCHEDULER` | — | `off` desliga o intervalo de 60 s (usado em testes) |

## Como ligar o Resend de verdade

1. Crie a chave em <https://resend.com/api-keys>.
2. Verifique o domínio remetente no painel do Resend (registros DNS SPF/DKIM). O `from`
   precisa usar um domínio verificado; para um teste rápido, `onboarding@resend.dev`
   só entrega para o e-mail da própria conta.
3. Suba a API com:
   ```powershell
   $env:RESEND_API_KEY="re_..."
   $env:EMAIL_FROM="Farol Amigo <farol@seudominio.com.br>"
   $env:APP_URL="https://app.seudominio.com.br"
   npm start
   ```
4. `GET /api/emails/settings` passa a devolver `provider: "resend"`. `POST /api/emails/send`
   faz `POST https://api.resend.com/emails` com `Authorization: Bearer`. Sucesso grava
   `status: "sent"` e `provider: "resend"`. Falha grava `status: "failed"` com o erro do
   Resend e **não** atualiza `last_sent_at` (o próximo ciclo pode tentar de novo).

## Decisões de implementação

1. **Fonte da lista.** `buildWeeklyDigest` usa `getDashboard(orgId).queue.slice(0, 5)`, ou
   seja, a mesma fila diversificada do painel (máx. 2 casos por motivo). O valor em jogo é a
   soma de `valueAtRiskCents` dos 5 itens, então assunto e faixa âmbar sempre batem.
2. **Assunto.** `${n} aluno(s) para ligar hoje · ${BRL} em jogo`. Singular em 1, plural nos
   demais (inclusive 0). O `toLocaleString` do Node pode emitir espaço não separável depois
   de `R$`; o e-mail normaliza para espaço comum.
3. **Próximo envio sem biblioteca.** `computeNextSendAt` lê ano/mês/dia/hora no fuso com
   `Intl.DateTimeFormat`, anda até 7 dias de calendário local e converte a hora de parede
   para UTC com duas passagens de offset. Em `America/Sao_Paulo` (UTC−3, sem DST) o
   resultado é sempre `hh:00 − 3h`; fusos com DST também funcionam.
4. **Modo prévia.** Sem chave, grava `<org>-<timestamp>.html` e `.txt` em
   `server/data/outbox/`, com `:` e `.` trocados por `-` no nome (Windows). `outboxFile`
   devolve o caminho absoluto do HTML. `preview: true` só quando houve gravação em disco.
5. **`dryRun`.** Monta o digest, devolve um `EmailLogEntry` efêmero (`status: "preview"`) e
   não grava log, nem arquivo, nem `last_sent_at`.
6. **`last_sent_at`.** É atualizado em `sent` e em `preview`, nunca em `failed`. Isso é o que
   impede o agendador de repetir a prévia a cada minuto na segunda. Um `POST` manual no mesmo
   dia também marca o dia — o agendador não dispara de novo depois.
7. **Guardas do agendador.** Flag `ticking` contra reentrância; `Set` de chave
   `org + dia local + hora:minuto` contra dois ticks no mesmo minuto; e comparação do
   `last_sent_at` convertido para o dia local contra duplicidade diária. O `fetch` do
   Resend tem timeout de 15 s. Cada org é isolada em `try/catch` (e o `setInterval` captura
   qualquer rejeição do tick): uma falha não derruba as outras nem o processo.
8. **Validação.** Zod valida a forma; as regras (1–10 destinatários, e-mail válido,
   `weekday` 0–6, `hour` 0–23) geram `422 unprocessable` com mensagem em pt-BR. Duplicados
   são removidos por comparação case-insensitive.
9. **Template.** Tabelas com 600 px, CSS inline, sem flex/grid/JS/imagem externa. Paleta da
   marca (`#101B1D`, `#E5A63C`, `#1F6256`, `#F7F3EA`), serifa Georgia no lugar de Fraunces,
   mono em data/números. Nome, plano, turma, motivo e roteiro passam por `escapeHtml`.
   Para recência o detalhe do motivo não repete a linha “há N dias sem aparecer”.
10. **Seed determinístico.** As preferências entram na mesma transação, com destinatários
    fictícios por organização:
    `gestao@academiamovimento.com.br` e `coordenacao@idiomashorizonte.com.br`.

## Verificação executada (2026-11-26)

- `npm run seed` do zero (`.db` apagado): OK em **6,3 s**; as 2 organizações ficaram com
  `email_settings` habilitado, segunda 07:00, São Paulo.
- `npx tsc -p tsconfig.server.json --noEmit`: **exit 0**.
- `PORT=3355 npm start`:
  - `GET /api/emails/settings` → `provider: preview`, `nextSendAt: 2026-11-30T10:00:00.000Z`
    (segunda 07:00 em UTC−3).
  - `GET /api/emails/preview` → assunto `5 alunos para ligar hoje · R$ 2.398,50 em jogo`,
    5 itens, HTML de **14.692 B**, texto de 1.906 B.
  - `POST /api/emails/send` → `preview: true`, `status: preview`, arquivo criado em
    `server/data/outbox/`.
  - HTML lido: 5 blocos 01–05, nenhum `undefined`/`NaN`, nomes presentes no HTML e no texto,
    sem `<script>`, sem flex/grid.
  - `GET /api/emails/log` → 1 registro `preview` com 5 itens.
  - `PUT /api/emails/settings` com 2 destinatários refletiu no `GET` seguinte.
  - `PUT` com `[]`, e-mail inválido, 11 e-mails, `weekday: 7`, `hour: 24` (e variantes
    decimais) → **422** com mensagem clara.
- `npx tsx server/scripts/test-scheduler.ts` (banco temporário, seed completo):
  - primeiro tick no horário forçado dispara 1 vez;
  - segundo tick em outro minuto do mesmo dia **não** dispara (guarda diária);
  - dois ticks no mesmo minuto disparam 1 vez (guarda de minuto);
  - `lastSentAt` gravado; log `preview` com 5 itens; HTML sem `undefined`/`NaN`.
- `BASE_URL=http://localhost:3355 npm run qa` → **26/26 PASS**.
- Exemplo final gerado:
  `server/data/outbox/acad-movimento-2026-11-26T18-24-37-621Z.html`
  (e o `.txt` equivalente).

## Pendências / riscos

- O caminho real do Resend não foi exercitado (sem chave paga). O código segue o contrato:
  `POST https://api.resend.com/emails`, `failed` + erro no log, sem tocar `last_sent_at`.
- O agendador é **in-process**. Duas instâncias da API rodando ao mesmo tempo teriam dois
  `setInterval`; a guarda de `last_sent_at` reduz a janela, mas não é um lock distribuído.
  Para produção multi-instância, usar um job único (cron externo) ou lock no banco.
- Falha de Resend não tem retry com backoff: a guarda de minuto evita repetição no mesmo
  minuto, mas o tick seguinte dentro da mesma hora pode tentar de novo.
- `server/data/outbox/` cresce sem limite; não há rotina de limpeza.
- A tela de preferências depende do front em paralelo; a API (`GET/PUT /emails/settings`,
  `GET /emails/preview`, `POST /emails/send`, `GET /emails/log`) já responde no shape de
  `shared/contracts.ts`.

