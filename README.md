# Farol Amigo

> Toda segunda, 7h, os 5 alunos que você precisa ligar.

O Farol Amigo é um **antecipador de problemas** para academias. Lê frequência, pagamentos
e acompanhamento de treino, cruza os sinais e mostra o que está acontecendo, o que vai
acontecer, quanto está em jogo e o que fazer antes de virar prejuízo. Para cada aluno
mapeado, gera também uma abordagem de contenção: estratégia, oferta, objeções, follow-up e
mensagem de WhatsApp pronta.

**Projeto de demonstração:** todos os dados são fictícios (Faker pt-BR + seed determinístico).
Nenhuma mensagem é enviada automaticamente para o aluno.

**Prévia online:** <https://leo-bsb.github.io/farol-amigo-preview/>  
**Repositório:** <https://github.com/Leo-bsb/farol-amigo-preview>

---

## Sumário

1. [O que o produto faz](#o-que-o-produto-faz)
2. [Requisitos](#requisitos)
3. [Começando em 5 minutos](#começando-em-5-minutos)
4. [Como rodar](#como-rodar)
5. [Demonstrações](#demonstrações)
6. [Estratégia de nicho](#estratégia-de-nicho)
7. [Antecipação e centro de problemas](#antecipação-e-centro-de-problemas)
8. [Variáveis de ambiente](#variáveis-de-ambiente)
9. [Scripts](#scripts)
10. [Como testar](#como-testar)
11. [Roteiro manual de aceite](#roteiro-manual-de-aceite)
12. [API rápida](#api-rápida)
13. [Estrutura do projeto](#estrutura-do-projeto)
14. [Dados, reset e limpeza](#dados-reset-e-limpeza)
15. [Prévia estática (Cloudflare Pages / GitHub Pages)](#prévia-estática-cloudflare-pages--github-pages)
16. [Custo e performance](#custo-e-performance)
17. [O que é real, fictício e fora de escopo](#o-que-é-real-fictício-e-fora-de-escopo)
18. [Roadmap e documentação](#roadmap-e-documentação)
19. [Problemas comuns](#problemas-comuns)

---

## O que o produto faz

- **Camada de nicho:** academia é o foco comercial atual; escola de idiomas usa o mesmo
  motor com vocabulário, benchmark e rótulos próprios.
- **Motor de risco explicável:** seis sinais (recência, queda de frequência, pagamento,
  tempo de casa, troca de horário, avaliação) com pesos ajustáveis.
- **Fila curta:** o dashboard mostra até 8 alunos priorizados por exposição
  (`score × valor em risco`), diversificando motivos.
- **Central de problemas:** cruza evasão, inadimplência e treino vencido em uma lista
  deduplicada por aluno, com evidência, janela prevista, impacto, confiança e ação.
- **Motor multi-domínio:** além da retenção, antecipa ocupação, treino/reavaliação,
  equipamentos, recebíveis e contratos. Cada domínio tem detectores, impacto com método
  visível, ação sugerida e módulo habilitado por plano.
- **Pro v2 — treino e reavaliação:** visão por aluno/professor, plano ativo, plano vencido,
  aderência, última avaliação e registro de plano/avaliação em um clique.
- **Financeiro:** recebíveis em atraso, cartão recusado, parcelas a vencer, acordos e
  contratos de fornecedor com renovação, aviso prévio e reajuste. Somente leitura; nenhuma
  cobrança é executada.
- **Cobrança do Farol:** integração Asaas pré-pronta com checkout, webhook e idempotência.
  Sem chave, roda em modo mock e não cobra ninguém.
- **Antecipação:** a tela `/app/problemas` mostra o que vai acontecer em 7, 30 e 90 dias,
  com filtro por domínio e resumo global por módulo.
- **Ficha do aluno:** histórico, frequência, pagamentos, timeline e ações.
- **Abordagem de contenção:** por aluno, com estratégia, ângulo de marketing, oferta,
  melhor horário, objeções, follow-up D+2/D+5/D+7 e mensagem pronta.
- **WhatsApp manual:** link `wa.me` abre o WhatsApp do gestor com o texto preenchido. O
  envio é humano; o sistema só registra o contato depois.
- **Follow-up:** quem foi contatado há 2+ dias e não voltou aparece na aba Follow-up e no
  e-mail de segunda.
- **Recuperação:** alunos distintos contatados, recuperados, conversão por motivo e por
  canal, valor salvo e retorno sobre o plano Farol.
- **Briefing de segunda:** o ritual de entrega. Chega com 5 nomes, roteiro, estratégia,
  link de WhatsApp, follow-up e bloco de problemas da semana.
- **E-mail de segunda:** continua sendo o hábito semanal; a sala de controle é o produto.
- **Calculadora pública:** na landing, mostra quantos alunos e quanto de receita saem por
  mês e quantos recuperados pagam o plano.

## Requisitos

| Item | Mínimo |
|---|---|
| Node.js | **22.5+** (o banco usa `node:sqlite` nativo) |
| npm | 10+ |
| Navegador | Chrome, Edge ou Firefox atualizados |
| Edge (opcional) | Necessário para `qa:ui` e `qa:flow` (usa `msedge` via `playwright-core`) |

Confira:

```bash
node -v
npm -v
```

> Se aparecer erro de `node:sqlite`, a versão do Node está antiga. Atualize para 22.5+.

## Começando em 5 minutos

```bash
npm install
npm run seed
npm run dev
```

Abra <http://localhost:5173>, escolha **Academia Movimento** ou **Idiomas Horizonte** e
clique em **Hoje**.

O `seed` cria `server/data/farol.db` com duas organizações, **1.660 alunos no banco**
(1.300 ativos e 360 cancelados) e histórico de 180 dias.
O `dev` sobe a API em `:3333` e o Vite em `:5173` (o Vite faz proxy de `/api` para `:3333`).

Para rodar como produção local (um único servidor):

```bash
npm run build
npm start
```

Abra <http://localhost:3333>.

## Como rodar

### Desenvolvimento

```bash
npm run dev
```

- Interface: <http://localhost:5173>
- API: <http://localhost:3333/api>
- Hot reload no servidor (`tsx watch`) e no front (Vite).

### Produção local

```bash
npm run build
npm start
```

- Interface + API: <http://localhost:3333>
- O Express serve `web/dist` e devolve `index.html` para rotas do SPA.
- Assets com hash recebem cache imutável; `index.html` fica `no-cache`.

### Porta diferente

PowerShell:

```powershell
$env:PORT="3400"; $env:SCHEDULER="off"; npm start
```

Bash:

```bash
PORT=3400 SCHEDULER=off npm start
```

> O Vite em desenvolvimento faz proxy fixo para `:3333`. Se mudar a porta da API no dev,
> ajuste `web/vite.config.ts` ou mantenha `3333`.

## Demonstrações

| Organização | Segmento | Alunos ativos | Unidades | Cidade |
|---|---|---|---|---|
| Academia Movimento | Academia | ~780 | 2 | Curitiba |
| Idiomas Horizonte | Escola de idiomas | ~520 | 1 | Curitiba |

Não há senha. A autenticação de demonstração usa `Authorization: Bearer demo:<orgId>`.

## Estratégia de nicho

O produto é **um microSaaS vertical multi-nicho**, não um projeto sob medida por empresa.

- **Academia é o foco comercial atual.**
- **Escola de idiomas** é o segundo pack, já usando o mesmo motor.
- O que muda por nicho: vocabulário, benchmark de churn, rótulos de avaliação, copy da
  landing e templates de abordagem.
- O que não muda: motor de risco, fila, e-mail, ações, recuperação e modelo de dados.

Packs ficam em `shared/niches.ts`; a organização escolhe o pack pelo `segment`.
Nenhum cliente precisa de fork de código.

## Antecipação e centro de problemas

A tela **Antecipação** (`/app/problemas`) é a sala de controle do gestor. Em vez de uma
lista de alunos, ela mostra problemas com:

- domínio (retenção, ocupação, treino, equipe, equipamentos, recebíveis ou contratos);
- tipo (evasão, inadimplência, treino, composto, turma, ativo etc.);
- janela prevista (7, 30 ou 90 dias);
- evidências que sustentam a previsão;
- impacto estimado em R$, com a fórmula visível (`impactBreakdown`);
- confiança;
- ações sugeridas com dono e prazo.

O motor deduplica por sujeito: um aluno com evasão + atraso + treino vencido aparece como
**risco composto**, não como três alertas; uma turma com vaga + no-show vira um problema de
ocupação; um ativo com preventiva + falha vira um problema de equipamento.

Módulos são habilitados por plano (`shared/modules.ts`): o Essencial mostra retenção; a
demo e o plano Rede mostram os demais domínios. A resposta também traz `modules` e
`summary.byDomain`, e o e-mail de segunda prioriza retenção antes dos outros domínios.

Endpoints: `GET /api/problems?horizon=7|30|90&domain=...`, `GET /api/modules` e
`POST /api/problems/:id/state`.

## Variáveis de ambiente

Todas são opcionais: o app funciona sem `.env`. Copie o exemplo se quiser configurar:

```bash
cp .env.example .env
```

| Variável | Padrão | Para que serve |
|---|---|---|
| `PORT` | `3333` | Porta da API/Express |
| `SCHEDULER` | ligado | `off` desliga o agendador do e-mail |
| `RESEND_API_KEY` | vazio | Com chave, envia e-mail real pelo Resend; sem chave, grava prévia em disco |
| `EMAIL_FROM` | `Farol Amigo <farol@farolamigo.com.br>` | Remetente verificado no Resend |
| `APP_URL` | `http://localhost:3333` | URL usada nos links do e-mail |
| `SEED` | `20261126` | Semente do gerador fictício |
| `SEED_DATE` | hoje | Data de referência do seed (`AAAA-MM-DD`) |
| `FAROL_DB_PATH` | `server/data/farol.db` | Caminho alternativo do SQLite (usado por testes) |
| `NODE_ENV` | — | `production` bloqueia `/api/admin/reseed` e endurece o webhook |
| `APP_TIMEZONE` | `America/Sao_Paulo` | Fuso de “hoje”, score e agendador |
| `CORS_ORIGIN` | vazio | Origens permitidas, separadas por vírgula; sem ela, produção bloqueia cross-origin |
| `MAX_IMPORT_ROWS` | `20000` | Limite de linhas por CSV |
| `ASAAS_API_KEY` | vazio | Sem chave, a cobrança roda em modo mock |
| `ASAAS_ENV` | `sandbox` | `sandbox` ou `production` |
| `ASAAS_BASE_URL` | sandbox/produção | URL da API do Asaas |
| `ASAAS_WEBHOOK_TOKEN` | vazio | Token do header `asaas-access-token` |
| `ASAAS_COMPANY_DOCUMENT` | vazio | CPF/CNPJ fallback do checkout |
| `VITE_API_BASE_URL` | vazio | Origem da API quando o front está no Pages |
| `BASE_URL` | detecta `:3334`/`:3333` | URL usada pelo smoke `npm run qa` |
| `UI_BASE_URL` | `http://localhost:3333` | URL usada por `qa:ui` e `qa:flow` |
| `STATIC_BASE_URL` | `http://localhost:4173` | URL usada por `qa:static` |

> Em produção real, `RESEND_API_KEY` é opcional apenas para o modo demonstração. O modo
> prévia **não envia e-mail**; ele grava HTML/TXT em `server/data/outbox/`.

## Scripts

| Script | Precisa de servidor? | O que faz |
|---|---|---|
| `npm run setup` | não | `npm install` + `npm run seed` |
| `npm run seed` | não | Recria o banco fictício (idempotente) |
| `npm run demo:data` | não | Gera o snapshot da prévia estática do Pages |
| `npm run pilot:message` | não | Gera WhatsApp, follow-up e e-mail personalizados para uma academia |
| `npm run build:pages` | não | Seed + snapshot + build estático para Cloudflare Pages |
| `npm run dev` | — | API + Vite em paralelo |
| `npm run build` | não | Build do front em `web/dist` |
| `npm start` | — | API + build na porta configurada |
| `npm run typecheck` | não | TypeScript do servidor e do front |
| `npm run qa` | **sim** | Smoke de todos os endpoints (51 checks) |
| `npm run qa:niche` | não | Integridade dos packs de nicho (7 checks) |
| `npm run qa:outreach` | não | Testes puros de telefone, `wa.me`, planos e campanha (15 checks) |
| `npm run qa:scheduler` | não | Guardas de duplo disparo do e-mail (7 checks, banco temporário) |
| `npm run qa:problems` | não | Motor multi-domínio: detectores, módulos, dedupe e estados (17 checks) |
| `npm run qa:pilot` | não | Gerador do kit piloto de abordagem (5 checks) |
| `npm run qa:training` | não | Pro v2: visão de treino, upsert de plano e avaliação (13 checks) |
| `npm run qa:finance` | não | Financeiro: recebíveis, contratos e acordo (11 checks) |
| `npm run qa:billing` | não | Asaas mock, webhook e idempotência (9 checks) |
| `npm run qa:ui` | **sim** | 16 screenshots com Edge; valida overflow, console e estados |
| `npm run qa:flow` | **sim** | 18 passos funcionais na UI; restaura o seed no fim |
| `npm run qa:static` | **sim** | QA da prévia estática (Pages) em `:4173` |

---

## Como testar

### Antes de começar

1. Instale e semeie:

```bash
npm install
npm run seed
```

2. Para os testes de API/UI, gere o build e suba o servidor em outro terminal:

```bash
npm run build
```

PowerShell:

```powershell
$env:SCHEDULER="off"; $env:PORT="3333"; npm start
```

Bash:

```bash
SCHEDULER=off PORT=3333 npm start
```

3. Confirme que a API respondeu:

PowerShell:

```powershell
Invoke-RestMethod http://localhost:3333/api/health | ConvertTo-Json
```

Bash:

```bash
curl http://localhost:3333/api/health
```

Resposta esperada: `status: "ok"`, duas organizações e 1.660 alunos.

> **Atenção:** `npm run qa` e `npm run qa:flow` criam ações, importam CSV e podem alterar o
> banco. Ambos restauram o seed no final. Não rode contra um banco com dados reais.

---

### 1. Testes rápidos (sem servidor)

```bash
npm run typecheck
npm run qa:niche
npm run qa:outreach
npm run qa:scheduler
npm run qa:problems
npm run qa:training
npm run qa:finance
npm run qa:billing
```

O que esperar:

| Comando | Resultado esperado |
|---|---|
| `npm run typecheck` | exit 0, sem erros |
| `npm run qa:niche` | 7/7 PASS |
| `npm run qa:outreach` | 15/15 PASS |
| `npm run qa:scheduler` | 7/7 PASS |
| `npm run qa:problems` | 17/17 PASS |
| `npm run qa:training` | 13/13 PASS |
| `npm run qa:finance` | 11/11 PASS |
| `npm run qa:billing` | 9/9 PASS |

`qa:scheduler` cria um banco temporário, força o horário do e-mail, testa duplo disparo e
apaga os arquivos temporários no fim. Não precisa de servidor.

---

### 2. Smoke de API

Com o servidor no ar:

```bash
npm run qa
```

O script procura primeiro `:3334` e, se não houver servidor, usa `:3333`. Para apontar
explicitamente:

PowerShell:

```powershell
$env:BASE_URL="http://localhost:3333"; npm run qa
```

Bash:

```bash
BASE_URL=http://localhost:3333 npm run qa
```

Resultado esperado: **51/51 PASS**. Ele cobre:

- autenticação demo e isolamento entre organizações;
- dashboard, fila, busca, paginação, detalhe do aluno;
- ações `call` e `whatsapp`;
- análises de mapa e recuperação;
- configurações e recálculo de pesos;
- importação CSV (preview + commit);
- e-mail (settings, preview, envio em prévia, log, validações);
- `/outreach/plan` nas faixas alto+médio e só alto;
- `/problems` com shape multi-domínio, filtro por domínio, estado e resumo por módulo;
- `/modules` com bloqueio por plano;
- `/training/overview` com shape e bloqueio no Essencial;
- `/finance/overview` com recebíveis e contratos;
- `/billing/status`, checkout mock e webhook Asaas ativando a org;
- reseed final.

---

### 3. Testes visuais com Edge

Com o servidor e o build no ar:

PowerShell:

```powershell
$env:UI_BASE_URL="http://localhost:3333"; npm run qa:ui
```

Bash:

```bash
UI_BASE_URL=http://localhost:3333 npm run qa:ui
```

Resultado esperado: **16/16 telas OK**, 0 overflow horizontal e 0 erro de console.
As imagens ficam em `server/data/qa/`:

- `landing.png` — inclui a calculadora de exposição;
- `entrar.png`;
- `app-hoje.png`;
- `app-aluno.png`;
- `app-alunos.png`;
- `app-abordagem.png`;
- `app-problemas.png`;
- `app-mapa.png`;
- `app-recuperacao.png` — inclui o banner de retorno do plano;
- `app-treino.png` — plano, reavaliação e aderência;
- `app-financeiro.png` — recebíveis e contratos;
- `app-ajustes.png` — inclui plano e cobrança mock;
- `app-mobile.png`;
- `app-abordagem-mobile.png`;
- `app-aluno-abordagem-mobile.png`;
- `idiomas-app.png`.

> O script usa o Edge instalado (`channel: "msedge"`). Se o Edge não estiver disponível,
> instale-o ou adapte `server/scripts/screenshot.mjs` para outro canal.

---

### 4. Prova funcional na UI

Com o servidor e o build no ar:

PowerShell:

```powershell
$env:UI_BASE_URL="http://localhost:3333"; npm run qa:flow
```

Bash:

```bash
UI_BASE_URL=http://localhost:3333 npm run qa:flow
```

Resultado esperado: **18/18 PASS**. O roteiro cobre:

1. abrir o roteiro na fila;
2. registrar “Retornou” e conferir o toast/`lastAction`;
3. abrir a ficha e alternar Resumo → Abordagem → Histórico → Financeiro → Ações;
4. filtrar alunos por “Alto” e buscar um nome;
5. abrir a Abordagem e clicar em **Registrar envio** de WhatsApp;
6. alternar para a aba **Follow-up**;
7. abrir a **Antecipação**, filtrar por domínio e alternar para 30 dias;
8. abrir **Treino**, filtrar e abrir o modal de avaliação;
9. abrir **Financeiro**, alternar para Contratos e abrir o modal de novo contrato;
10. abrir Recuperação, conferir o ROI e alternar Motivo ↔ Canal;
11. bloquear pesos somando 99;
12. salvar pesos somando 100 e recalcular;
13. abrir a prévia do e-mail e conferir o HTML;
14. desativar, salvar e reativar as preferências de e-mail;
15. recarregar e confirmar que as preferências persistem;
16. enviar e-mail em modo prévia e conferir o histórico;
17. importar CSV pela interface;
18. confirmar que não houve erro de console.

No fim, o script restaura o seed.

---

### 5. Suíte completa (copiar e colar)

#### PowerShell (Windows)

Terminal 1:

```powershell
cd D:\scripts\FarolAmigo
npm install
npm run typecheck
npm run qa:niche
npm run qa:outreach
npm run qa:scheduler
npm run qa:problems
npm run qa:training
npm run qa:finance
npm run qa:billing
npm run seed
npm run build

$env:SCHEDULER="off"; $env:PORT="3333"; npm start
```

Terminal 2:

```powershell
cd D:\scripts\FarolAmigo
$env:BASE_URL="http://localhost:3333"; npm run qa
$env:UI_BASE_URL="http://localhost:3333"; npm run qa:ui
$env:UI_BASE_URL="http://localhost:3333"; npm run qa:flow
```

#### Bash / macOS / Linux

Terminal 1:

```bash
cd /caminho/FarolAmigo
npm install
npm run typecheck
npm run qa:niche
npm run qa:outreach
npm run qa:scheduler
npm run qa:problems
npm run qa:training
npm run qa:finance
npm run qa:billing
npm run seed
npm run build

SCHEDULER=off PORT=3333 npm start
```

Terminal 2:

```bash
cd /caminho/FarolAmigo
BASE_URL=http://localhost:3333 npm run qa
UI_BASE_URL=http://localhost:3333 npm run qa:ui
UI_BASE_URL=http://localhost:3333 npm run qa:flow
```

Ao final, encerre o servidor com `Ctrl+C` e confira se a porta ficou livre:

PowerShell:

```powershell
Get-NetTCPConnection -LocalPort 3333 -ErrorAction SilentlyContinue
```

Bash:

```bash
lsof -i :3333
```

---

### 6. Interpretando os resultados

| Sinal | Significado |
|---|---|
| `PASS` / `OK` | Verificação passou |
| `FAIL` em `qa` | Contrato, banco ou regra de negócio quebrou; o detalhe mostra o campo |
| `FAIL` em `qa:ui` | Erro de console, overflow, skeleton preso ou texto de erro na tela |
| `FAIL` em `qa:flow` | Um passo de UI não completou; há screenshot `flow-falha-N.png` |
| `Nenhum servidor respondeu` | Suba `npm start` ou aponte `BASE_URL` |
| `skeleton ainda visível` | API lenta/indisponível; confira `/api/health` |
| `overflow horizontal` | Regressão de layout; veja o PNG da tela |

Os números de checks podem mudar quando novos testes forem adicionados. Use os valores
acima como referência da versão atual.

---

## Roteiro manual de aceite

Se quiser validar sem scripts, siga esta ordem.

### 1. Landing e calculadora

1. Abra <http://localhost:3333>.
2. Role até **Preço**.
3. Mova os sliders de alunos, mensalidade e churn.
4. Confira:
   - alunos perdidos/mês e receita perdida/mês mudam na hora;
   - “quantos alunos recuperados pagam o plano” é recalculado;
   - o CTA “Ver a fila com meus números” leva para `/entrar`.
5. Não deve haver erro no console (F12).

### 2. Entrar e Hoje

1. Abra `/entrar`, escolha **Academia Movimento**.
2. Em **Hoje**, confira os cards de risco, churn, recuperação e a fila de 8 alunos.
3. Clique em **Ver roteiro** em um aluno.
4. Use os botões **Ligou**, **Retornou**, **Sem resposta** e **Registrar ação**.
5. Use os atalhos `J`/`K` para navegar, `Enter` para abrir a ficha e `R` para registrar
   retorno.
6. Abra a ficha e confira as abas **Resumo**, **Abordagem**, **Histórico**,
   **Financeiro** e **Ações**.

### 3. Abordagem, WhatsApp e follow-up

1. Abra **Abordagem** no menu.
2. Confira o resumo da campanha, valor em jogo e sequência da semana.
3. Filtre por **Alto + médio** / **Só alto**.
4. Em um card, confira estratégia, ângulo, oferta, melhor horário, objeções e follow-up.
5. Clique em **Abrir no WhatsApp**:
   - deve abrir `wa.me` com a mensagem preenchida;
   - nada é enviado automaticamente.
6. Clique em **Registrar envio**:
   - aparece o toast “Contato por WhatsApp registrado.”;
   - o card/ficha passa a ter uma ação `whatsapp`.
7. Clique em **Follow-up**:
   - devem aparecer contatos com 2+ dias sem retorno;
   - quem foi registrado agora não deve aparecer.
8. Abra a ficha de um aluno e use **Registrar ação**:
   - escolha o canal **WhatsApp** ou **Ligação**;
   - escolha o desfecho e salve.

### 4. Antecipação e problemas

1. Abra **Antecipação** no menu.
2. Alterne o horizonte entre **7, 30 e 90 dias**.
3. Confira o resumo: problemas previstos, valor em jogo, compostos e abertos.
4. Filtre por **Evasão**, **Inadimplência**, **Treino** e **Compostos**.
5. Abra um card com **2+ sinais**:
   - veja evidências, janela prevista, confiança, impacto e ações com dono/prazo;
   - clique em **Abrir ficha** para conferir o aluno.
6. Confira se o e-mail de segunda agora traz o bloco **Problemas da semana**.

### 5. Recuperação e ROI

1. Abra **Recuperação**.
2. Alterne 30 / 60 / 90 dias.
3. Confira o banner **Retorno do Farol**:
   - valor recuperado;
   - custo do plano no período;
   - múltiplo de retorno e saldo.
4. Alterne **Motivo** ↔ **Canal** na tabela.
5. Confira se a linha **WhatsApp** aparece e se a soma dos canais faz sentido.
6. Confira as últimas ações (ligação, WhatsApp, e-mail, visita).

### 6. E-mail de segunda

1. Abra **Ajustes**.
2. Vá até **E-mail de segunda**.
3. Clique em **Ver prévia**.
4. Confira no iframe:
   - 5 alunos;
   - valor em jogo;
   - roteiro e estratégia;
   - botão **Abrir WhatsApp com a mensagem pronta**;
   - seção **Retomar contato**.
5. Clique em **Enviar agora**:
   - sem `RESEND_API_KEY`, o modo é prévia;
   - o HTML/TXT é gravado em `server/data/outbox/`;
   - o histórico mostra `PRÉVIA`.
6. Confira se os links do e-mail apontam para `APP_URL`.

### 7. Ajustes, pesos e CSV

1. Em **Ajustes**, altere um peso para somar 99:
   - o botão de salvar deve ficar desabilitado;
   - a mensagem “A soma está em 99 de 100.” deve aparecer.
2. Volte a soma para 100 e salve:
   - os scores são recalculados;
   - o toast confirma.
3. Importe `docs/exemplos/alunos-exemplo.csv`:
   - veja o preview, o mapeamento e os avisos;
   - confirme o commit;
   - confira o histórico de importações.

### 8. Mobile

1. Abra o DevTools e use 390 × 844.
2. Confira:
   - navegação horizontal no topo;
   - cards empilhados;
   - fila sem overflow;
   - ficha com rodapé de WhatsApp, Ligar e Registrar;
   - calculadora da landing empilhada.

---

## API rápida

Base: `http://localhost:3333/api`

### Autenticação demo

```bash
curl -X POST http://localhost:3333/api/auth/demo \
  -H "Content-Type: application/json" \
  -d '{"orgId":"acad-movimento"}'
```

PowerShell:

```powershell
$session = Invoke-RestMethod -Method Post http://localhost:3333/api/auth/demo `
  -ContentType "application/json" `
  -Body '{"orgId":"acad-movimento"}'
$headers = @{ Authorization = "Bearer $($session.token)" }
```

O token resultante é `demo:acad-movimento`.

### Endpoints principais

| Método | Rota | O que retorna |
|---|---|---|
| `GET` | `/api/health` | status, organizações, alunos, snapshot |
| `GET` | `/api/dashboard` | cards, fila de 8, churn, turmas |
| `GET` | `/api/risk/queue?band=high&limit=10` | fila |
| `GET` | `/api/students?page=1&pageSize=25` | base paginada |
| `GET` | `/api/students/:id` | ficha completa |
| `POST` | `/api/actions` | registra ação (`call`, `whatsapp`, `email`, `visit`) |
| `GET` | `/api/outreach/plan?limit=10` | planos de abordagem |
| `GET` | `/api/analytics/map` | mapa de evasão |
| `GET` | `/api/problems?horizon=7&domain=equipment` | problemas por domínio, com módulos e resumo |
| `GET` | `/api/modules` | módulos habilitados/bloqueados por plano |
| `POST` | `/api/problems/:id/state` | resolve, descarta ou marca em andamento |
| `GET` | `/api/training/overview?status=&instructor=` | plano, reavaliação e aderência |
| `PUT` | `/api/training/plans/:studentId` | cria/atualiza plano |
| `POST` | `/api/training/assessments` | registra reavaliação |
| `GET` | `/api/finance/overview?status=` | recebíveis + contratos + resumo |
| `GET` | `/api/finance/contracts` | contratos de fornecedor |
| `POST` | `/api/finance/contracts` | cria contrato |
| `PUT` | `/api/finance/contracts/:id` | atualiza contrato |
| `DELETE` | `/api/finance/contracts/:id` | cancela contrato (soft delete) |
| `POST` | `/api/finance/renegotiations` | registra acordo sem cobrar |
| `GET` | `/api/billing/status` | status da assinatura Farol |
| `POST` | `/api/billing/checkout` | checkout Asaas ou mock |
| `POST` | `/api/webhooks/asaas` | webhook público com idempotência |
| `GET` | `/api/analytics/recovery?days=30` | recuperação + ROI + canais |
| `GET` | `/api/emails/preview` | HTML/texto do e-mail |
| `POST` | `/api/emails/send` | envia (ou grava prévia) |
| `GET` | `/api/settings` | pesos, limites, importações |
| `POST` | `/api/import/preview` | valida CSV |
| `POST` | `/api/import/commit` | importa CSV |

Exemplo de plano de abordagem:

```powershell
Invoke-RestMethod "http://localhost:3333/api/outreach/plan?limit=3" -Headers $headers |
  ConvertTo-Json -Depth 5
```

Exemplo de ação WhatsApp:

```powershell
$student = (Invoke-RestMethod "http://localhost:3333/api/risk/queue?limit=1" -Headers $headers).items[0]
Invoke-RestMethod -Method Post http://localhost:3333/api/actions -Headers $headers `
  -ContentType "application/json" `
  -Body (@{ studentId = $student.id; kind = "whatsapp"; outcome = "reached"; note = "Mensagem enviada pelo WhatsApp." } | ConvertTo-Json)
```

Contrato completo: [`shared/contracts.ts`](shared/contracts.ts) e [`docs/API.md`](docs/API.md).

---

## Estrutura do projeto

```
FarolAmigo/
├─ shared/contracts.ts          # tipos de API (fonte única de verdade)
├─ shared/modules.ts            # módulos e planos (Essencial/Rede/Demonstração)
├─ shared/niches.ts             # packs de nicho: academia (padrão) e escola
├─ server/
│  ├─ src/index.ts              # Express, CORS, rate limit, cache, rotas, estático
│  ├─ src/db/schema.sql         # DDL idempotente (treino, financeiro, billing, equipamentos)
│  ├─ src/db/client.ts          # conexão, migrate e migrações incrementais
│  ├─ src/db/seed.ts            # gerador de dados fictícios
│  ├─ src/services/scoring.ts   # motor de risco
│  ├─ src/services/niche.ts     # resolve o pack da organização
│  ├─ src/services/outreach.ts  # estratégia, oferta, wa.me
│  ├─ src/services/problems.ts  # fachada do motor de problemas
│  ├─ src/problems/            # context, registry, prioridade e detectores por domínio
│  ├─ src/services/training.ts  # Pro v2: plano, reavaliação e aderência
│  ├─ src/services/finance.ts   # recebíveis, contratos e acordos
│  ├─ src/services/asaas.ts     # cobrança do Farol (mock/real)
│  ├─ src/services/students.ts  # fila em lote, ficha, follow-up
│  ├─ src/services/analytics.ts # dashboard, mapa, recuperação, ROI
│  ├─ src/services/email.ts     # briefing semanal
│  ├─ src/routes/*.ts           # endpoints
│  └─ scripts/                  # smoke, testes, screenshots, flow, demo estático
├─ web/
│  ├─ src/pages/                # Landing, Hoje, Antecipação, Alunos, Abordagem, Treino, Financeiro, Mapa, Recuperação, Ajustes
│  ├─ src/components/           # design system + abordagem/WhatsApp/ProblemCard/Billing
│  ├─ src/lib/                  # API, hooks, formatadores, sessão, demo estático
│  └─ vite.config.ts            # aliases, proxy, base do Pages, code splitting
├─ Dockerfile / fly.toml        # API + volume SQLite
├─ wrangler.toml                # Cloudflare Pages (prévia estática)
├─ docs/                        # arquitetura, API, marca, QA, deploy, Asaas
└─ package.json
```

## Dados, reset e limpeza

- Banco padrão: `server/data/farol.db`.
- O seed é determinístico: `SEED=20261126`.
- `SEED_DATE` controla a data de referência. Sem ele, usa o dia corrente — por isso números
  de churn e fila podem variar de uma data para outra.
- Para recriar do zero:

PowerShell:

```powershell
# pare o servidor primeiro
Remove-Item server\data\farol.db* -Force -ErrorAction SilentlyContinue
npm run seed
```

Bash:

```bash
# pare o servidor primeiro
rm -f server/data/farol.db*
npm run seed
```

- Prévia de e-mail: `server/data/outbox/`.
- Screenshots de QA: `server/data/qa/`.
- O banco e os artefatos de dados são gerados e não entram no Git.

## Prévia estática (Cloudflare Pages / GitHub Pages)

Para apresentar a parceiros sem subir API/banco, existe um modo de demo estática. O
Pages serve o front; um snapshot real do seed é carregado como JSON e o cliente de demo
responde às mesmas rotas em memória.

**URL publicada (GitHub Pages):** <https://leo-bsb.github.io/farol-amigo-preview/>

- Cobre a **Academia Movimento** (foco atual) com mais de 100 alunos acionáveis, fichas,
  abordagem, treino, financeiro e cobrança mock.
- Ações, treino, financeiro, e-mail, pesos e importação são **simulados** e não persistem.
- O selo “Prévia estática · dados fictícios” aparece no canto da tela.
- Usa `HashRouter`, então as rotas ficam `/#/app`, `/#/app/treino` etc.

Gerar e testar localmente:

```powershell
npm run build:pages
npx vite preview --config web/vite.config.ts --port 4173
$env:STATIC_BASE_URL="http://localhost:4173"; npm run qa:static
```

Abra <http://localhost:4173/>. O Cloudflare Pages usa `npm ci && npm run build:pages`,
output `web/dist` e `wrangler.toml`. Detalhes em [docs/DEPLOY.md](docs/DEPLOY.md).

> O snapshot (`web/public/demo-data.json`) contém apenas dados fictícios do seed. Não use
> esse modo para dados reais de cliente.

## Custo e performance

- Rotas do app usam `React.lazy` + `Suspense`; a landing não baixa o chunk de gráficos
  (~397 kB).
- Entry inicial ~107 kB + React ~166 kB; CSS ~68 kB. A landing não baixa gráficos.
- Treino (~22 kB), Financeiro (~32 kB) e Ajustes (~53 kB) entram por rota.
- `compression()` no Express, cache imutável para assets com hash e `_headers` no Pages.
- Fila e contexto de problemas em lote; sem consulta por aluno no loop.
- O motor de abordagem é puro e roda em memória.
- A prévia estática inclui só os ~108 alunos acionáveis, não a base inteira.
- Testes de carga e cache de `outreach` por snapshot ficam para bases maiores.

## O que é real, fictício e fora de escopo

**Real:** motor de risco, motor multi-domínio, Pro v2, financeiro, checkout Asaas mock,
modelo de dados, fluxos, UI, e-mail, importação CSV, métricas, testes e migrações.

**Fictício:** organizações, alunos, telefones, e-mails, pagamentos, ações e resultados.
Os números de recuperação e payback da demonstração não são promessa comercial.

**Fora de escopo por decisão de produto:**
- login com senha e multiusuário real (hoje é seleção de organização demo);
- cobrança real em produção (há checkout/webhook Asaas pré-prontos, mas o modo padrão é mock);
- envio automático de mensagem para o aluno;
- integração com ERP/catraca;
- WhatsApp Cloud API.

## Roadmap e documentação

- [Arquitetura](docs/ARCHITECTURE.md) — stack, motor de risco, abordagem, custo.
- [API](docs/API.md) — todos os endpoints e campos.
- [Design](docs/DESIGN.md) — identidade e componentes.
- [Marca](docs/BRAND.md) — tom de voz e copy aprovada.
- [QA](docs/QA.md) — rodadas de teste e evidências.
- [QA 2026-11-28](docs/QA-2026-11-28.md) — evidências da rodada multi-domínio/Pro v2.
- [Plano SaaS](docs/PLANO-SAAS.md) — custo, conversão, retenção e roadmap 30/60/90.
- [Plano de expansão](docs/PLANO-EXPANSAO.md) — motor de problemas e módulos.
- [Especificação dos módulos](docs/ESPECIFICACAO-MODULOS.md) — coleta, detectores e impacto.
- [Piloto para academias](docs/PILOTO-ACADEMIAS.md) — WhatsApp, follow-up, e-mail, objeções e oferta.
- [Deploy e custos](docs/DEPLOY.md) — Cloudflare Pages, API, free tier e enxugamento.
- [Asaas](docs/ASAAS.md) — cobrança do Farol, mock, webhook e produção.
- [Time](docs/TEAM.md) — divisão de frentes.

Próximos bloqueios de produção: Auth real, billing em produção (chave Asaas + CNPJ),
Postgres/migrações, importação v2 de histórico de presença/pagamento, LGPD,
observabilidade e backup. Rate limit, CI, CORS allowlist e timezone já estão pré-prontos.
Antes de abrir o pack de escola, valide o pack de academia com 3–5 pilotos pagos e
meça ativação, contatos por semana, follow-up, recuperação e payback.

## Problemas comuns

**“Nenhum servidor respondeu” no `npm run qa`**
Suba o servidor (`npm start`) ou aponte `BASE_URL` para a porta correta.

**Porta 3333 ocupada**

PowerShell:

```powershell
Get-NetTCPConnection -LocalPort 3333 -State Listen |
  ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }
```

Ou use `PORT=3400` e ajuste `BASE_URL`/`UI_BASE_URL`.

**`node:sqlite` não encontrado**
Atualize o Node para 22.5+.

**Banco travado ou inconsistente**
Pare o servidor, apague `server/data/farol.db*` e rode `npm run seed`.

**`qa:ui` falha ao abrir o navegador**
O script usa o Edge instalado (`msedge`). Instale o Edge ou altere o canal em
`server/scripts/screenshot.mjs`.

**Acentos estranhos no terminal PowerShell**
O JSON é UTF-8; o console pode estar em outra página de código. Use:

```powershell
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
```

**E-mail não sai**
Sem `RESEND_API_KEY`, o modo é prévia e grava em `server/data/outbox/`. Para envio real,
configure a chave e um domínio verificado no Resend.

**Quero limpar o outbox**
Apague os arquivos de `server/data/outbox/` com o servidor parado.

---

Feito para rodar localmente sem Docker, sem conta e sem rede. O deploy (Cloudflare Pages,
Fly.io/Render, Supabase/Postgres) fica para a próxima etapa.
