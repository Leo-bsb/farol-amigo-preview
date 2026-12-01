# QA — integração e verificação de ponta a ponta

> **Documento histórico (26/11/2026).** Para a rodada atual — motor multi-domínio,
> Pro v2, financeiro e Asaas — veja [`QA-2026-11-28.md`](QA-2026-11-28.md).

**Projeto:** Farol Amigo
**Data:** 26 de novembro de 2026
**Responsável:** Nina (orquestração / QA)
**Escopo:** integração do backend (Dara) com o front (Ugo), contrato, build, API,
interface real e prova funcional. O seed é determinístico (`SEED=20261126`) com data
de referência no dia corrente.

## Ambiente

| Item | Valor |
|---|---|
| SO | Windows (PowerShell) |
| Node | v24.16.0 |
| npm | 11.13.0 |
| Navegador | Microsoft Edge 158.0.4370.33 via `playwright-core` (`channel: "msedge"`) |
| Banco | SQLite nativo (`node:sqlite`), `server/data/farol.db` |
| Servidor testado | `npm start` em `http://localhost:3333` (build de produção) |
| Resolução das capturas | 1440×1000 e 390×844, `deviceScaleFactor: 1` |

> O relógio do ambiente é 26/11/2026 (quinta-feira). As capturas mostram “quinta-feira,
> 26 de novembro” no conteúdo e “Quinta, 26 de nov” na topbar — verificado após a
> correção do fuso descrita abaixo.

## Resultado geral

**Aceite atendido.** Os quatro comandos obrigatórios passam, os 26 checks de API passam,
as 10 telas são capturadas sem erro de console nem estado de erro, e os 8 passos
funcionais passam. Nenhuma mudança de contrato foi necessária.

| Verificação | Resultado | Evidência |
|---|---|---|
| `npm run typecheck` (server + web) | **PASS** | exit 0 |
| `npm run seed` | **PASS** | 780 + 520 ativos; high 46/32; churn 6,2%/4,3% |
| `npm run build` | **PASS** | exit 0; chunk de 818,63 kB (aviso aceitável) |
| `npm run qa` (smoke de API) | **PASS** | 26/26 |
| `npm run qa:ui` (10 telas) | **PASS** | 10/10, 0 erro de console |
| `npm run qa:flow` (prova funcional) | **PASS** | 8/8, seed restaurado |
| `npm start` + `/` | **PASS** | HTTP 200, HTML de 945 bytes (não o JSON de instrução) |
| `npm start` + `/app/mapa` (deep link) | **PASS** | HTTP 200, mesmo HTML do SPA |
| Isolamento entre organizações | **PASS** | aluno da escola com token da academia → 404 |
| Erros 401 / 400 / 404 / 422 | **PASS** | shapes de `ApiError` conferidos |
| Sem processos órfãos ao final | **PASS** | porta 3333 liberada após encerrar o servidor |

## 1. Verificações estáticas e banco

```text
npm run typecheck  → exit 0
npm run seed       → 5–8 s · Academia Movimento 780 ativos / Idiomas Horizonte 520 ativos
npm run build      → 2.852 módulos · dist gerado · aviso de chunk > 500 kB
```

O build só emite o aviso de tamanho do bundle (Recharts), aceito pelo escopo.

## 2. Smoke de API — 26/26

Script: `server/scripts/smoke.ts` (`npm run qa`).
Sem `BASE_URL`, o script procura primeiro `:3334` e, se não houver servidor, usa `:3333`
(servidor de produção). Também aceita `PORT` e `BASE_URL`.

```text
health                                 PASS   1660 alunos no banco
auth/orgs                              PASS   2 orgs
auth/demo academia                     PASS   token demo:acad-movimento
auth/demo escola                       PASS   token demo:idiomas-horizonte
401 sem token                          PASS   Token ausente ou inválido
401 org desconhecida                   PASS   Organização desconhecida
GET /dashboard + shape                 PASS   8 na fila · high 46 · mid 51
GET /risk/queue?band=high&limit=5      PASS   5 itens high · total 46
GET /risk/queue?search=<nome>          PASS   busca "César" encontrou 16 itens
GET /students paginação                PASS   página 2 · 10 de 780
GET /students filtros band+unit        PASS   25 alunos mid na unidade
GET /students/:id detalhe              PASS   27 eventos · 6 parcelas
404 aluno inexistente                  PASS   Aluno não encontrado
404 rota /api desconhecida             PASS   Rota não encontrada
POST /actions + lastAction             PASS   ação returned + linha atualizada
GET /actions?days=30                   PASS   91 ações, ordem decrescente
GET /analytics/map + shape             PASS   4 modalidades · 14 faixas · 28 turmas
GET /analytics/recovery + shape        PASS   91 contatados · 24 retornos · 26,4%
GET /settings + shape                  PASS   soma 100 · combo 1,15 · 2 unidades
PUT /settings/weights (soma 100)       PASS   recalcula e restaura os pesos
422 pesos somando 99                   PASS   A soma dos pesos deve ser exatamente 100
400 corpo inválido                     PASS   Corpo da requisição inválido
POST /import/preview (CSV exemplo)     PASS   8 linhas · 7 colunas · mapping correto
POST /import/commit + histórico        PASS   8 inseridos · histórico registrado
isolamento entre organizações          PASS   aluno da escola invisível na academia
POST /admin/reseed restaura o seed     PASS   volta a 1660 alunos
```

Validação de shape: cada resposta foi conferida contra os tipos de `shared/contracts.ts`
(campos obrigatórios, tipos, enums de risco/desfecho/pagamento, arrays não vazios quando
o seed garante dados, soma de pesos, `lastAction` após ação). O smoke também confere
paginação, busca, filtro por unidade, 404 cross-org e os status 401/400/404/422.

## 3. Capturas de tela — 10/10

Script: `server/scripts/screenshot.mjs` (`npm run qa:ui`). Todas as capturas passaram por:
`networkidle`, espera do seletor principal, ausência de skeleton (15 s), ausência de
“Não foi possível”/“Tentar de novo”, ausência de `NaN`/`undefined`, checagem de overflow
horizontal e coleta de `console.error`/`pageerror`.

| Tela | Arquivo | O que mostra |
|---|---|---|
| Landing (full page) | `server/data/qa/landing.png` | hero, mock do e-mail, problema, como funciona, o que não é, preço, garantia, FAQ, CTA, rodapé |
| Entrar | `server/data/qa/entrar.png` | dois cartões de demonstração, selo “dados fictícios” |
| Hoje | `server/data/qa/app-hoje.png` | contexto, 4 StatCards, fila de 8, churn e turmas em alerta |
| Ficha do aluno | `server/data/qa/app-aluno.png` | drawer 560 px, score 100, motivos, frequência 12 semanas |
| Alunos | `server/data/qa/app-alunos.png` | busca, filtros, tabela, paginação |
| Mapa de evasão | `server/data/qa/app-mapa.png` | 4 stats, churn 6m, modalidades, tempo de casa, heatmap |
| Recuperação | `server/data/qa/app-recuperacao.png` | 4 stats, barras semanais, conversão por motivo, últimas ações |
| Ajustes | `server/data/qa/app-ajustes.png` | organização, limites, pesos somando 100, importação |
| Hoje (mobile) | `server/data/qa/app-mobile.png` | 390×844, topo no lugar, cards empilhados, fila |
| Idiomas Horizonte | `server/data/qa/idiomas-app.png` | segunda org, 520 alunos, 18 recuperados, 4,3% churn |

## 4. Inspeção visual — problemas encontrados e corrigidos

As imagens foram abertas e julgadas uma a uma. Além do “está bonito”, os achados abaixo
eram bugs reais de integração/dados ou copy enganosa. Todos foram corrigidos e as telas
foram recapturadas.

| # | Problema | Impacto | Correção |
|---|---|---|---|
| 1 | Datas `AAAA-MM-DD` eram interpretadas como UTC; no fuso do Brasil apareciam um dia antes | “Quarta-feira, 25” no dia 26; “Aluno desde 01/05” quando era 02/05; última visita errada em todas as telas | `parseDate` em `web/src/lib/format.ts` monta data civil no fuso local |
| 2 | Legenda do gráfico de churn ficava fora da altura fixa do componente | Legenda sobrepunha a borda do card em Hoje e Mapa | `ChurnChart` separa a altura do plot da legenda |
| 3 | `scrollIntoView` da fila rodava no primeiro carregamento | No mobile a página abria rolada e escondia contexto e “Em risco alto” | `Today` só rola após navegação por `J`/`K` |
| 4 | Coluna “Última visita” repetia a mesma data absoluta para visitas antigas | Duas linhas idênticas (`21/10/2026` / `21/10/2026`) | segunda linha só aparece quando a primeira é relativa |
| 5 | “1 visitas em 30d” e “1 visitas” na ficha | Concordância visível em dado real do seed (Idiomas) | singular/plural em `QueueRow` e `StudentDrawer` |
| 6 | Subtítulo de Alunos usava o total filtrado como “alunos na base” | Filtro Alto exibia “46 alunos na base” | subtítulo usa o total da organização; o filtro continua em “resultados” |
| 7 | “1 resultados” e “Faltam 1 pontos.” | microcopy | singular/plural em `Students` e `Settings` |
| 8 | Sinal com 0 pontos desenhava uma barra mínima de 2% | “Pouco tempo de casa 0 pts” parecia ter pontuação | largura zero quando `points === 0` |
| 9 | Conversão por motivo usava 0 casas e o card usava 1 | 23% ao lado de 25,6% na mesma tela | `formatPct` padrão de 1 casa em `Recovery` |
| 10 | “Quanto mais novo o aluno, maior o risco” contradizia os dados (365+ tinha 25,6%) | copy prometia algo que o gráfico não mostrava | subtítulo neutro: “Churn acumulado por faixa de tempo de casa” |
| 11 | “27 de 5 ligações na semana” era ambíguo | parecia erro de cálculo | “27 ligações esta semana · meta 5” |
| 12 | Landing usava “Sem mensagem automática”, diferente de `BRAND.md` | copy fora do aprovado | “Sem mandar mensagem para ninguém” |
| 13 | Ponto separador ficava pendurado no fim da linha no mobile | ruído visual em 390 px | separador oculto abaixo de `sm` |

Nenhuma correção exigiu mudar `shared/contracts.ts` ou `docs/API.md`.

## 5. Prova funcional na interface — 8/8

Script: `server/scripts/qa-flow.mjs` (`npm run qa:flow`). Usa o Edge do sistema, sessão
real em `localStorage["farol.session.v1"]` e restaura o seed via `/api/admin/reseed` no
final.

| Passo | Resultado | Evidência |
|---|---|---|
| Abrir “Ver roteiro” na fila e conferir o texto | **PASS** | `server/data/qa/flow-roteiro.png` |
| Registrar “Retornou”: toast + `lastAction`/linha atualizados | **PASS** | `server/data/qa/flow-toast-retorno.png` |
| Abrir ficha e trocar Resumo → Histórico → Financeiro → Ações | **PASS** | `server/data/qa/flow-ficha-acoes.png` |
| Filtrar alunos por “Alto” e buscar “César Melo” (1 resultado) | **PASS** | `server/data/qa/flow-alunos-filtro.png` |
| Ajustes: soma 99 bloqueia o botão e mostra “Falta 1 ponto” | **PASS** | `server/data/qa/flow-ajustes-99.png` |
| Ajustes: soma 100 salva, recalcula e mostra toast | **PASS** | `server/data/qa/flow-ajustes-salvo.png` |
| Importar CSV pela interface: prévia + 8 inseridos + histórico | **PASS** | `server/data/qa/flow-import-csv.png` |
| Console sem `error`/`pageerror` durante todo o fluxo | **PASS** | — |

## 6. Contrato e integração

- `GET /api/health`, `/`, `/app/mapa` entregues pelo Express de produção com o build.
- Sessão do front lida de `farol.session.v1`; token `Bearer demo:<orgId>` aceito em toda
  rota protegida; 401 limpa a sessão.
- Dashboard, fila, detalhe, ações, mapa, recuperação, settings, pesos, preview, commit e
  reseed exercitados contra o mesmo banco do seed.
- O front não inventa campo: `lib/api.ts` consome apenas `shared/contracts.ts`.
- `PUT /settings/weights` valida soma, combo e thresholds; salvou e restaurou os pesos
  originais durante o teste.
- Importação: `preview` e `commit` validados com `docs/exemplos/alunos-exemplo.csv`;
  a UI também foi exercitada via `FileReader`.

## 7. Pendências, limitações e riscos residuais

1. **E-mail na tabela de Alunos (contrato).** `QueueItem` não tem `email`; a segunda linha
   mostra unidade · turma. Incluir o e-mail exigiria mudar `shared/contracts.ts`, o
   servidor e `docs/API.md` juntos. Não foi feito por não ser necessário para o aceite.
   Mitigação atual: o e-mail completo aparece na ficha.
2. **`lastSyncAt` inclui recálculo de score.** Depois de salvar pesos, “sincronizada agora”
   significa “score recalculado”, não “importação nova”. O contrato não define a
   semântica; a leitura pode confundir. Sugestão: separar `lastImportAt` de
   `lastScoreRunAt` em uma próxima versão.
3. **Meta semanal fixa em 5.** `actionsTarget` é semanas desde o snapshot × 5 e, no demo,
   resulta sempre 5. A fila mostra 27 ligações contra meta 5 — correto, mas o produto pode
   querer uma meta proporcional à base. É decisão de produto, não bug de contrato.
4. **Estados de erro/vazio não foram exaustivamente reexercitados ao vivo.** O código tem
   loading/empty/error em todas as telas e o handoff do front os validou por interceptação;
   nesta rodada foram cobertos o caminho feliz, a busca com 1 resultado e o bloqueio de
   pesos. Falta um teste automatizado de “servidor fora do ar” e “org sem alunos”.
5. **Acessibilidade.** Contraste e foco foram conferidos visualmente; não foi rodada uma
   auditoria automática (axe) nem varredura completa de teclado. Os atalhos `J/K/Enter/R`
   não foram automatizados nesta rodada; `Esc` fechou a ficha no fluxo.
6. **Performance não foi remedida.** O smoke confere shape e o seed; o handoff da Dara
   registra 30–36 ms de média no dashboard. Não houve benchmark concorrente nesta QA.
7. **Bundle de 818,63 kB** (aviso do Vite). Funciona; code-split por rota/gráfico fica como
   melhoria de deploy.
8. **Breakpoints.** Foram verificados 1440×1000 e 390×844; a faixa intermediária
   (1024–1280) não foi capturada tela a tela nesta rodada.
9. **Mobile.** A sidebar vira faixa horizontal no topo; “Ajustes” fica no scroll da faixa.
   É o comportamento entregue pelo front, sem slide-over com backdrop.

## 8. Como reproduzir

```powershell
cd D:\scripts\FarolAmigo
npm run typecheck
npm run seed
npm run build
npm start                       # deixa a API/UI em :3333

# em outro terminal:
npm run qa                      # detecta :3334 ou :3333; 26 checks
npm run qa:ui                   # 10 PNGs em server/data/qa
npm run qa:flow                 # 8 passos funcionais; restaura o seed

# encerrar o servidor ao final e conferir:
Get-NetTCPConnection -LocalPort 3333 -ErrorAction SilentlyContinue
```

As capturas ficam em `server/data/qa/` (diretório gerado, fora do build).

## 9. Encerramento

O servidor de produção e o browser foram encerrados ao final da verificação. A porta
3333 não tinha processo escutando após o encerramento (`Get-NetTCPConnection -LocalPort
3333` sem resultados). O banco ficou no estado do seed (780 + 520 ativos), restaurado pelo
`qa:flow`.

---

## 10. Rodada 2 — diversidade dos dados (revisão do orquestrador)

Depois do aceite inicial, o orquestrador identificou um problema de credibilidade:
os 8 primeiros da fila tinham **motivo e valor idênticos** ("risco combinado",
score 100, R$ 479,70). Isso enfraquecia justamente o argumento do produto
(motivo e roteiro por pessoa) e fazia a base parecer sintética.

### Correções aplicadas

| # | Mudança | Arquivo |
|---|---|---|
| 1 | Coortes nomeadas no seed: ecency (50%), requency (45%), combo (5%), payment e lapsing na faixa média. Cada perfil gera um motivo dominante distinto. | server/src/db/seed.ts |
| 2 | Fila ordenada por **exposição** (score × valor em risco), não só por valor. | server/src/services/students.ts |
| 3 | Fila do dia **diversificada**: no máximo 2 casos por motivo dominante, o resto por exposição. Evita oito scripts iguais e garante que o caso combinado apareça. | server/src/services/analytics.ts |
| 4 | Churn por modalidade ignora bases com menos de 15 alunos (Natação com 5 distorcia o gráfico em 60%). Subtítulo passou a explicitar "acumulado em 180 dias". | server/src/services/analytics.ts, web/src/pages/MapPage.tsx |
| 5 | Rótulos "ordenado por risco × valor" na fila e no mock da landing. | web/src/pages/Today.tsx, web/src/pages/Landing.tsx |
| 6 | docs/API.md atualizado com a regra de ordenação. | docs/API.md |

### Resultado verificado

- 
pm run typecheck → exit 0
- 
pm run build → exit 0
- 
pm run seed → 780 + 520 ativos · 5,3 s
- 
pm run qa → **26/26 PASS**
- 
pm run qa:ui → **10/10 PASS**, 0 erro de console
- Fila da Academia Movimento agora mistura 92/75/75/73/67 com três motivos e valores
  de R$ 479,70 a R$ 359,70; Idiomas Horizonte mostra combinado, ausência e queda de
  frequência.
- Banco restaurado ao estado do seed ao final; portas 3333 e 5173 livres.

### Pendência herdada (não bloqueante)

- O topo da fila ainda concentra planos Mensais (maior valor), por desenho da regra de
  exposição. Se o objetivo comercial for mostrar variedade de ticket, basta reduzir o
  peso do plano na ordenação — decisão de produto, não bug.

---

## 11. Rodada 3 — e-mail + identidade v2

**Data:** 26 de novembro de 2026
**Escopo:** integrar as duas entregas paralelas — e-mail de segunda com agendador e prévia
(backend) e identidade visual v2 "farol de bairro" com landing redesenhada (front) — e
provar contrato, build, interface e fluxo funcional.
**Ambiente:** Windows / PowerShell, Node v24.16.0, Edge via `playwright-core`,
SQLite nativo (`node:sqlite`), `SEED=20261126`, data de referência 26/11/2026.
**Servidor:** `PORT=3370`, `SCHEDULER=off` em toda a rodada, build de produção em `web/dist`.

### Resultado geral

**Aceite atendido.** Nenhuma mudança de contrato foi necessária. O e-mail responde ao
contrato de `docs/API.md`, o agendador não duplica disparo, as 10 telas passam com a
identidade v2 e o fluxo funcional cobre o e-mail de ponta a ponta.

| Verificação | Resultado | Evidência |
|---|---|---|
| `npm run typecheck` (server + web) | **PASS** | exit 0 |
| `npm run seed` (banco apagado antes) | **PASS** | 780 + 520 ativos · 41/35 high · 67/54 mid · 6,2%/4,2% churn |
| `npm run build` | **PASS** | exit 0 · 2.853 módulos · chunk 846,91 kB (aviso) |
| `npm run qa` (smoke de API) | **PASS** | **38/38** (antes 26) |
| `npx tsx server/scripts/test-scheduler.ts` | **PASS** | 7/7 guardas do agendador |
| `npm run qa:ui` (10 telas) | **PASS** | **10/10** · 0 erro de console · 0 overflow |
| `npm run qa:flow` (prova funcional) | **PASS** | **12/12** · seed restaurado |
| `POST /api/admin/reseed` | **PASS** | volta a 1.660 alunos |
| Zero processo órfão | **PASS** | porta 3370 liberada no encerramento |

### Smoke de API — 38/38

Os 12 checks novos cobrem o contrato de `/emails/*`:

```text
GET /emails/settings                    PASS   provider preview · próxima 2026-11-30T10:00:00.000Z · weekday 1 · hour 7
GET /emails/preview                     PASS   5 alunos para ligar hoje · R$ 2.398,50 em jogo · 14.729 B de HTML
POST /emails/send (prévia em disco)     PASS   preview true · HTML e TXT em server/data/outbox · log gravado
GET /emails/log                         PASS   1 registro · status preview · 5 itens
PUT /emails/settings (2 destinatários)  PASS   reflete no GET seguinte
422 destinatários vazios                PASS   Informe ao menos um destinatário de e-mail
422 e-mail inválido                     PASS   Destinatário inválido: nao-e-email
422 11 destinatários                    PASS   O e-mail de segunda aceita no máximo 10 destinatários
422 weekday 7                           PASS   O dia da semana deve estar entre 0 (domingo) e 6 (sábado)
422 hour 24                             PASS   A hora do envio deve estar entre 0 e 23
isolamento de preferências de e-mail    PASS   academia 2 destinatários · escola 1 · PUT de uma não altera a outra
POST /emails/send dryRun não grava log  PASS   devolve 5 itens sem arquivo, log ou lastSentAt
```

O preview conferido no smoke tem 5 blocos numerados `01`–`05`, assunto com "em jogo",
HTML > 6 kB e nenhum `undefined`/`NaN`. O `outboxFile` foi aberto em disco e validado.
O dry run não alterou a contagem de `email_log`.

**Agendador:** `test-scheduler.ts` passou nas 7 asserções — seed cria as preferências das
2 organizações; primeiro tick no horário forçado dispara; tick em outro minuto do mesmo dia
não dispara; `lastSentAt` é gravado; log é `preview` com 5 itens; dois ticks no mesmo minuto
disparam uma vez; HTML sem `undefined`/`NaN`.

### Capturas — 10/10

| Tela | Arquivo | Julgamento |
|---|---|---|
| Landing (full page) | `server/data/qa/landing.png` | farol e feixe âmbar visíveis, textura de carta náutica, seções 01–05, assimetria intencional sem bloco vazio |
| Entrar | `server/data/qa/entrar.png` | dois cartões de papel, selo “dados fictícios”, farol e coordenadas |
| Hoje | `server/data/qa/app-hoje.png` | 4 StatCards, fila numerada, roteiro, churn e turmas em alerta |
| Ficha do aluno | `server/data/qa/app-aluno.png` | drawer 560 px, score 92, motivos e frequência em 12 semanas |
| Alunos | `server/data/qa/app-alunos.png` | tabela hairline, filtros, paginação e valores tabulares |
| Mapa de evasão | `server/data/qa/app-mapa.png` | churn, modalidades, tempo de casa e heatmap em escala de maré |
| Recuperação | `server/data/qa/app-recuperacao.png` | contatados × recuperados, conversão por motivo e últimas ações |
| Ajustes | `server/data/qa/app-ajustes.png` | organização, limites, pesos e o início do bloco de e-mail (CSV coberto no fluxo) |
| Hoje (mobile 390×844) | `server/data/qa/app-mobile.png` | faixa de navegação no topo, cards empilhados, sem sobreposição |
| Idiomas Horizonte | `server/data/qa/idiomas-app.png` | segunda org: 35 high, 4,2% churn, moeda e percentuais em pt-BR |

Evidências do fluxo de e-mail:

| Arquivo | Conteúdo |
|---|---|
| `server/data/qa/flow-email-preview.png` | modal com iframe do HTML real, 5 blocos, faixa “Valor em jogo” |
| `server/data/qa/flow-email-preferencias.png` | desativado → salvo → reativado → salvo, status e próximo envio |
| `server/data/qa/flow-email-historico.png` | envio manual em prévia, toast com arquivo do outbox, histórico `PRÉVIA` |
| `server/data/qa/flow-email-persistencia.png` | após reload: Ativo, segunda 07:00, histórico presente |

### Inspeção visual e de conteúdo

- **Formatação pt-BR verificada no DOM** em todas as telas: `6,2%`, `R$ 37.874,30`,
  `há 45 dias`, `1.200`, `1–1 de 1`. Nenhum decimal com ponto ou moeda fora do padrão.
- **Gráficos:** eixos de 0–8% sem colisão, meses `jun`…`nov` legíveis, tooltip do churn
  devolveu `SET · Churn 2,7% · Setor 4,1%`. Barras semanais e heatmap sem rótulo cortado.
- **Mobile:** 390×844 sem scroll horizontal; a faixa de navegação rola internamente e não
  sobrepõe o conteúdo.
- **Copy vs `docs/BRAND.md`:** headline, subhead, apoio, CTAs, problema, como funciona,
  “o que não é”, preços (R$ 297 / R$ 247 / R$ 490 / R$ 1.200), garantia de 30 dias,
  FAQ de 5 itens e CTA final conferem. O bloco de pilotos aparece como
  “números ilustrativos”, sem case, logo ou depoimento inventado.
- **Vocabulário proibido:** varredura no DOM e no código não encontrou “IA”, “algoritmo”,
  “machine learning”, “revolucionário” ou “disruptivo”. O único falso positivo foi a
  inicial “IA” de uma aluna na tabela.
- **Dados fictícios:** aviso presente na landing (rodapé e “nomes fictícios” no cartão),
  no login (selo por cartão + rodapé) e nos Ajustes (selo no cabeçalho).
- **E-mail:** o iframe mostra o HTML de verdade (14.729 B, 5 blocos), o assunto e o valor
  em jogo batem com `/emails/preview`, e o histórico exibe `PRÉVIA` + arquivo do outbox.

### Defeitos encontrados e corrigidos

| # | Defeito | Impacto | Correção |
|---|---|---|---|
| 1 | `qa:flow` cobrava que a aba ativa começasse com “Ações”; a v2 acrescenta o contador ao rótulo (`AÇÕES2`) | falso FAIL na ficha do aluno | asserção passou a comparar o rótulo sem caixa e por substring |
| 2 | Smoke tinha 26 checks e nenhum de e-mail | contrato do e-mail não provado na integração | acrescentados 12 checks (settings, preview, send/outbox, log, PUT, 5×422, isolamento, dryRun) → 38/38 |
| 3 | README dizia 26 checks, não citava e-mail no `qa:flow` e listava o e-mail transacional como “próximo passo” | documentação defasada | scripts e próximos passos atualizados |
| 4 | Artefatos temporários (`shot-email.mjs`, `check-mapa.mjs`, `flow-falha-3.png`, `email-preview.png`) | ruído no diretório de QA | removidos |

**Nenhum defeito de produto foi encontrado nesta rodada.** A identidade visual aprovada foi
mantida; não houve troca de paleta, fontes ou estrutura da landing.

### Riscos residuais

1. **Caminho real do Resend não exercitado** (sem chave paga). O código segue o contrato e o
   modo `preview` está provado; falta um teste com domínio verificado.
2. **Agendador in-process.** Duas instâncias da API teriam dois `setInterval`; a guarda de
   `lastSentAt` reduz a janela, mas não é lock distribuído.
3. **Outbox sem retenção.** `server/data/outbox/` cresce a cada envio de prévia; não há
   rotina de limpeza.
4. **Prévia usa o momento da geração.** Um envio manual no meio da semana mostra a data
   corrente e a fila do dia; o disparo agendado de segunda mostra segunda. É um preview
   honesto, mas não é o artefato de segunda.
5. **Divergência histórica de números do seed.** O snapshot desta rodada é 41 high / 67 mid
   (Academia) e 35/54 (Idiomas). O handoff da Dara registra 46/51; os números atuais são os
   reproduzíveis pelo seed 20261126 nesta data. Não afeta contrato nem telas.
6. **Bundle de 846,91 kB** (Recharts). Funciona; code-split por rota/gráfico segue como
   melhoria de deploy.
7. **Breakpoints intermediários (1024–1280)** não foram capturados tela a tela; a rodada
   cobre 1440×1000 e 390×844.

### Como reproduzir

```powershell
cd D:\scripts\FarolAmigo
npm run typecheck
Remove-Item server\data\farol.db* -Force -ErrorAction SilentlyContinue
npm run seed
npm run build

$env:PORT="3370"; $env:SCHEDULER="off"; npm start   # terminal 1

$env:BASE_URL="http://localhost:3370"; npm run qa   # 38 checks
$env:UI_BASE_URL="http://localhost:3370"; npm run qa:ui
$env:UI_BASE_URL="http://localhost:3370"; npm run qa:flow
npx tsx server/scripts/test-scheduler.ts

# encerrar o servidor e conferir:
Get-NetTCPConnection -LocalPort 3370 -ErrorAction SilentlyContinue
```

---

## 12. Rodada 4 — abordagem e WhatsApp manual

**Data:** 26 de novembro de 2026
**Escopo:** camada de abordagem sobre a fila, com estratégia, oferta, objeções,
follow-up e link `wa.me`; remoção do N+1 da fila.
**Servidor:** `PORT=3400`, `SCHEDULER=off`, build de produção em `web/dist`.

### Resultado geral

**Aceite atendido.** Nenhum envio automático foi criado: o link abre o WhatsApp do
gestor com o texto preenchido. O contrato ganhou `phone`, `classSchedule` e `outreach`
em `QueueItem`, e a rota `GET /outreach/plan` foi provada nas duas faixas de risco.

| Verificação | Resultado | Evidência |
|---|---|---|
| `npm run typecheck` | **PASS** | server + web, exit 0 |
| `npm run qa:outreach` | **PASS** | 14/14 testes puros (telefone, link, 7 motivos, campanha) |
| `npm run qa` | **PASS** | **40/40** (2 checks novos de `/outreach/plan`) |
| `npm run build` | **PASS** | 2.857 módulos · 861,13 kB (aviso de bundle) |
| `npm run qa:ui` | **PASS** | **13/13** telas · 0 overflow · 0 erro de console (inclui ficha mobile na aba Abordagem) |
| `npm run qa:flow` | **PASS** | **12/12** · aba Abordagem incluída na ficha |
| `GET /outreach/plan` (Academia) | **PASS** | 8 fichas · 108 alunos high+mid · R$ 37.874,30 · 5 motivos |
| `GET /emails/preview` | **PASS** | HTML 20.651 B com `wa.me` e estratégia; texto idem |
| Telefones sem link | **PASS** | 0/100 na Academia; fallback para `ligacao` testado |

### O que foi construído

- `server/src/services/outreach.ts` — motor puro por motivo dominante. Telefone
  normalizado para `55` + DDD + número; 0800/DDD inválido/dígitos errados → sem link.
- `GET /outreach/plan` — fila high+mid com plano completo e resumo de campanha
  (alunos, valor, motivos e sequência de 5 passos).
- Página **Abordagem** e aba **Abordagem** na ficha; botão WhatsApp na fila, na ficha
  e no e-mail de segunda.
- `loadQueueContext` — turma, última visita, frequência 30d e última ação em 4 consultas
  por página, no lugar de 4–5 por aluno.

### Como reproduzir

```powershell
cd D:\scripts\FarolAmigo
npm run typecheck
npm run qa:outreach
npm run build
$env:PORT="3400"; $env:SCHEDULER="off"; npm start

$env:BASE_URL="http://localhost:3400"; npm run qa
$env:UI_BASE_URL="http://localhost:3400"; npm run qa:ui
$env:UI_BASE_URL="http://localhost:3400"; npm run qa:flow
```

### Riscos residuais desta rodada

1. **WhatsApp Web x aplicativo.** O `wa.me` abre o app/WhatsApp Web conforme o ambiente
   do gestor; o comportamento de foco varia por navegador. O envio continua manual.
2. **Telefone do cadastro.** A qualidade do link depende do telefone importado. Números
   fixos (10 dígitos) são aceitos; o WhatsApp pode não existir para eles. A interface
   mantém a ligação como alternativa.
3. **Copy é sugestão operacional.** Ofertas como reencaixe e acordo de pagamento precisam
   estar autorizadas pela academia/escola. Nenhum desconto é inventado pelo sistema.

---

## 13. Rodada 5 — custo, conversão e retenção

**Data:** 26 de novembro de 2026
**Escopo:** reanálise SaaS; calculadora de exposição na landing; WhatsApp como canal
registrável; fila de follow-up; retorno do plano e conversão por canal; compressão, cache
e code-split.
**Servidor:** `PORT=3400`, `SCHEDULER=off`, build de produção.

### Resultado geral

**Aceite atendido.** A landing não baixa mais o chunk de gráficos, o WhatsApp passa a
entrar na medição, o e-mail carrega o follow-up e a Recuperação prova o retorno do plano.

| Verificação | Resultado | Evidência |
|---|---|---|
| `npm run typecheck` | **PASS** | server + web, exit 0 |
| `npm run qa:outreach` | **PASS** | 14/14 |
| `npm run qa` | **PASS** | **41/41** (inclui `POST /actions` com `kind: whatsapp`) |
| `npm run build` | **PASS** | 2.860 módulos · entry 101,80 kB · React 165,70 kB · charts 397,07 kB |
| `npm run qa:ui` | **PASS** | **13/13** telas · 0 overflow · 0 erro de console |
| `npm run qa:flow` | **PASS** | **15/15** (WhatsApp, follow-up, ROI/canal, e-mail com retomada) |
| `GET /api/emails/preview` | **PASS** | 5 alunos · 22.250 B · seção "Retomar contato" · `wa.me` |
| `GET /api/analytics/recovery` | **PASS** | 60 alunos únicos · 23 retornos · payback 6,8× |
| Compressão/cache | **PASS** | `Content-Encoding: gzip`; assets `max-age=31536000, immutable` |
| Migração `actions.kind` | **PASS** | banco antigo reconstruído; `POST /actions` WhatsApp aceito |

### O que foi construído

- **Landing:** calculadora de exposição com alunos, ticket e churn; mostra alunos/receita
  perdidos por mês e quantos recuperados pagam o plano. Sem promessa de taxa.
- **WhatsApp:** novo `ActionKind` `whatsapp`, migração automática do CHECK, seletor de canal
  no registro de ação e botão "Registrar envio" no card de abordagem.
- **Follow-up:** aba na Abordagem para contatos com 2+ dias sem retorno; badge "Retomar" na
  fila e no card; seção "Retomar contato" no e-mail de segunda.
- **Retorno:** `OrgSummary.monthlyFeeCents`, `paybackMultiple`, `netValueCents` e conversão
  por canal na Recuperação. Contagem por alunos distintos, não tentativas.
- **Custo:** `compression()`, cache imutável para assets com hash, `index.html` sem cache,
  rotas lazy e `manualChunks`. O primeiro carregamento da landing não inclui Recharts.
- **Plataforma:** `engines >=22.5`, `tsx` em dependências de runtime e `docs/PLANO-SAAS.md`
  com diagnóstico, alavancas e roadmap 30/60/90.

### Como reproduzir

```powershell
cd D:\scripts\FarolAmigo
npm run typecheck
npm run qa:outreach
npm run build
$env:PORT="3400"; $env:SCHEDULER="off"; npm start

$env:BASE_URL="http://localhost:3400"; npm run qa
$env:UI_BASE_URL="http://localhost:3400"; npm run qa:ui
$env:UI_BASE_URL="http://localhost:3400"; npm run qa:flow
```

### Riscos residuais desta rodada

1. **Preço do plano ainda é tabela pública.** `monthlyFeeCents` deriva de Essencial/Rede e
   unidades; contratos com desconto anual ou rede precisam de coluna no banco.
2. **Follow-up é derivado.** Não existe data explícita de próximo contato nem job de
   lembrete; a regra é 2+ dias desde `lastAction`.
3. **WhatsApp continua manual.** O botão registra o envio, mas não confirma entrega/leitura.
4. **Métricas de recuperação são por aluno distinto.** Um aluno com múltiplas ações conta
   uma vez na conversão; `byKind` conta a ação que teve o desfecho.
5. **Admin/reseed ainda depende de `NODE_ENV`.** Antes de deploy, exigir token/flag
   explícita e rate limit.
6. **Auth demo permanece forjável.** É decisão de demonstração; produção exige Auth real.
7. **Seed de ações.** `kindDeck` é embaralhado para distribuir retornos entre canais; os
   números mudam se o seed ou a data de referência mudar.

---

## 14. Rodada 6 — camada de nicho, academia primeiro

**Data:** 27 de novembro de 2026
**Escopo:** extrair a camada de nicho, tornar academia o pack padrão e manter escola como
segundo pack usando o mesmo motor. A landing passa a falar primeiro com academia; a ficha
e a fila usam o vocabulário do nicho.
**Servidor:** `PORT=3400`, `SCHEDULER=off`, build de produção.

### Resultado geral

**Aceite atendido.** O produto deixa de ser “academia e escola misturados” e passa a ter
uma configuração explícita de nicho, sem fork de código e sem mudar o schema.

| Verificação | Resultado | Evidência |
|---|---|---|
| `npm run typecheck` | **PASS** | server + web, exit 0 |
| `npm run qa:niche` | **PASS** | **7/7** packs e pesos |
| `npm run qa:outreach` | **PASS** | **15/15** (inclui vocabulário academia × escola) |
| `npm run qa:scheduler` | **PASS** | 7/7 guardas do e-mail |
| `npm run seed` | **PASS** | 780 + 520 ativos · high 41/35 · mid 67/54 |
| `npm run build` | **PASS** | entry 103,93 kB · React 165,70 kB · charts 397,07 kB |
| `npm run qa` | **PASS** | **41/41** |
| `npm run qa:ui` | **PASS** | **13/13** telas · 0 overflow · 0 erro de console |
| `npm run qa:flow` | **PASS** | **15/15** · seed restaurado |

### O que foi construído

- `shared/niches.ts`: packs `academia` (padrão) e `escola` com vocabulário, benchmark,
  avaliação, pesos, thresholds, preço e copy de landing.
- `server/src/services/niche.ts`: resolve o pack pelo `segment` da organização.
- `QueueItem.niche`: a UI sabe qual vocabulário usar sem consultar configuração global.
- `scoring.loadSettings` e o seed usam os pesos/thresholds do pack.
- `analytics` usa o benchmark e o preço do pack.
- `outreach` usa o vocabulário do pack (`instrutor`/`professor`, `treino`/`aula`,
  `reavaliação física`/`teste de nível`).
- Landing academia-first: eyebrow, subhead e rodapé vêm do pack de academia.
- Ficha, fila, cards e “Turmas em alerta” usam o vocabulário do nicho.

### Como reproduzir

```powershell
cd D:\scripts\FarolAmigo
npm run typecheck
npm run qa:niche
npm run qa:outreach
npm run qa:scheduler
npm run seed
npm run build

$env:PORT="3400"; $env:SCHEDULER="off"; npm start

$env:BASE_URL="http://localhost:3400"; npm run qa
$env:UI_BASE_URL="http://localhost:3400"; npm run qa:ui
$env:UI_BASE_URL="http://localhost:3400"; npm run qa:flow
```

### Riscos residuais

1. **Só academia está validada comercialmente.** Escola é pack técnico; falta piloto real.
2. **Preço é o mesmo nos dois packs.** A tabela pública ainda não foi validada por nicho.
3. **Pesos são iguais nos dois packs.** Ajustar com dados reais de escola.
4. **Vocabulário não cobre 100% da UI.** Termos genéricos como “visita” e “frequência”
   ainda aparecem em pontos secundários.
5. **Pack é arquivo, não banco.** Um cliente enterprise que precise de vocabulário próprio
   exige configuração por tenant; não foi feito nesta rodada.
6. **Importação continua igual.** A camada de nicho não resolve o histórico de presença e
   pagamentos; isso segue como prioridade de ativação real.

---

## 15. Rodada 7 — centro de problemas e antecipação

**Data:** 27 de novembro de 2026
**Escopo:** transformar a fila de alunos em **centro de problemas** com evasão,
inadimplência e treino vencido; adicionar a tela Antecipação (7/30/90 dias), briefing no
e-mail e o sinal de treino no seed. Trabalho em dupla: núcleo/API/e-mail por um agente,
tela de Problemas por outro.

### Resultado geral

**Aceite atendido.** O produto agora mostra problemas deduplicados por aluno, com
evidência, janela, impacto, confiança e ação. O e-mail deixou de ser apenas a fila e passou
a carregar o bloco “Problemas da semana”.

| Verificação | Resultado | Evidência |
|---|---|---|
| `npm run typecheck` | **PASS** | server + web, exit 0 |
| `npm run qa` | **PASS** | **43/43**, incluindo 2 checks de `/problems` |
| `npm run qa:scheduler` | **PASS** | 7/7 |
| `npm run build` | **PASS** | entry 104,36 kB · charts 397,07 kB |
| `npm run qa:ui` | **PASS** | **14/14** telas, incluindo `app-problemas.png` |
| `npm run qa:flow` | **PASS** | **16/16**, incluindo Antecipação 30 dias |
| `GET /problems?horizon=7` | **PASS** | 24 problemas · R$ 14.291 · 19 compostos |
| `GET /emails/preview` | **PASS** | 24.585 B com bloco “Problemas da semana” |

### O que foi construído

- `Problem` / `ProblemCenterResponse` em `shared/contracts.ts`.
- `server/src/services/problems.ts`: cruza churn, payment e training; deduplica por aluno;
  gera evidências, janela 7/30/90, confiança, impacto e ações com dono/prazo.
- `GET /problems?horizon=7|30|90`.
- `training_plans` no schema e no seed (plano ativo, vencido ou ausente).
- Tela **Antecipação** (`/app/problemas`) com horizonte, filtro por tipo, resumo, cards de
  evidência/ação e abertura da ficha.
- Banner de Antecipação na tela Hoje.
- E-mail de segunda com bloco **Problemas da semana**.
- Demo estática atualizada para incluir `/problems`.

### Como reproduzir

```powershell
cd D:\scripts\FarolAmigo
npm run typecheck
npm run qa:niche
npm run qa:outreach
npm run qa:scheduler
npm run seed
npm run build

$env:PORT="3400"; $env:SCHEDULER="off"; npm start

$env:BASE_URL="http://localhost:3400"; npm run qa
$env:UI_BASE_URL="http://localhost:3400"; npm run qa:ui
$env:UI_BASE_URL="http://localhost:3400"; npm run qa:flow
```

### Riscos residuais

1. **Treino é sinal, não prescrição.** Só `updated_at`/`status`/`instructor`; não há
   biblioteca de exercícios nem edição de treino.
2. **Importação de treino/pagamento ainda é limitada.** O seed cobre o demo; o CSV real
   precisa evoluir para histórico de presença, treino e pagamentos.
3. **Problemas fora da fila de risco** entram como `student: null`; a ficha abre pelo
   `studentId`, mas o card não mostra score/risco.
4. **`impactCents` é estimativa.** Soma valor em risco e atraso; não é previsão contábil.
5. **Sem histórico de problemas.** O centro é calculado on-the-fly; ainda não há tabela
   `problems` com status/resolução persistidos.
6. **Alerta ainda é semanal.** O próximo passo é priorização diária e notificações de
   problemas críticos.

