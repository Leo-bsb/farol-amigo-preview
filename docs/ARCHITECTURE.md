# Arquitetura — Farol Amigo

## Stack

| Camada | Escolha | Por quê |
|---|---|---|
| API | Node 24 + Express 4 + TypeScript (`tsx`) | zero build, roda em qualquer lugar |
| Banco | SQLite nativo (`node:sqlite`, Node 22.5+) | zero compilação nativa, demo local instantânea; troca para Postgres/Supabase com SQL padrão |
| Front | React 18 + Vite 6 + TypeScript | build estático → Cloudflare Pages |
| Entrega | `compression` + cache imutável para assets com hash | menos egress e carregamento inicial menor |
| Estilo | Tailwind CSS v4 (`@tailwindcss/vite`) | tokens em `web/src/styles.css` |
| Gráficos | Recharts | leve, sem dependência de serviço |
| Dados fictícios | `@faker-js/faker` (pt_BR) + PRNG com semente | reprodutível |

## Nichos

O Farol é um microSaaS vertical multi-nicho com **motor compartilhado**. Não existe fork
por cliente nem por segmento.

| Camada | Onde vive | O que muda |
|---|---|---|
| Core | `server/src/services/*` | risco, fila, abordagem, e-mail, recuperação |
| Niche pack | `shared/niches.ts` | vocabulário, benchmark, avaliação, copy da landing, preço |
| Tenant | `organizations`, `settings` | unidades, planos, pesos, destinatários |

Academia é o pack padrão (`DEFAULT_NICHE`). Escola é o segundo pack. O `segment` da
organização escolhe o pack; `QueueItem.niche` expõe a escolha para a UI. O vocabulário
entra na abordagem (`instrutor`/`professor`, `treino`/`aula`, `reavaliação física`/`teste
de nível`) e nos rótulos da ficha.

Adicionar um nicho novo deve ser:
1. criar um pack em `shared/niches.ts`;
2. criar um seed/demo, se necessário;
3. validar copy, benchmark e mapeamento de importação.

Não criar um segundo backend, um segundo banco ou um fork do repositório.

## Estrutura

```
FarolAmigo/
├─ shared/contracts.ts        # tipos de API (fonte única de verdade)
├─ shared/niches.ts           # packs de nicho (academia padrão, escola)
├─ server/
│  ├─ src/index.ts            # bootstrap, middlewares, estático
│  ├─ src/db/schema.sql       # DDL
│  ├─ src/db/client.ts        # conexão + migrate
│  ├─ src/db/seed.ts          # gerador de dados fictícios
│  ├─ src/db/seed-config.ts   # organizações, turmas, parâmetros
│  ├─ src/services/scoring.ts # motor de risco
│  ├─ src/services/outreach.ts # estratégia, oferta e wa.me por aluno
│  ├─ src/services/analytics.ts
│  ├─ src/routes/*.ts
│  ├─ src/lib/http.ts         # erros, validação, auth demo
│  └─ data/farol.db           # banco gerado (ignorado no git)
└─ web/
   ├─ src/lib/api.ts          # cliente tipado
   ├─ src/components/*        # design system
   └─ src/pages/*             # telas
```

## Multi-tenancy

Cada linha de `students`, `classes`, `actions`, `risk_scores`, `imports` pertence a
`org_id`. **Toda** consulta filtra por `org_id` do token. Nunca confie em `orgId`
vindo do corpo da requisição.

## Modelo de dados

```sql
organizations(id, name, segment, city, plan, created_at)
units(id, org_id, name, address)
students(id, org_id, unit_id, name, email, phone, plan_name, plan_value_cents,
         joined_at, status, cancelled_at, cancel_reason)
classes(id, org_id, unit_id, name, modality, weekday, start_time, duration_min,
        capacity, instructor, level)
enrollments(id, student_id, class_id, started_at, ended_at)
attendance(id, student_id, class_id, date, present)          -- rollup diário
payments(id, student_id, due_date, paid_at, amount_cents, status)
assessments(id, student_id, date, type)
training_plans(id, student_id, updated_at, status, instructor)  -- status: active | stale
risk_scores(id, org_id, student_id, snapshot_date, score, band,
            reasons_json, value_at_risk_cents, created_at)
actions(id, org_id, student_id, risk_score_id, kind, outcome, note,
        created_by, created_at, returned_at)
settings(org_id PRIMARY KEY, weights_json, combo_multiplier, high_threshold,
         mid_threshold, updated_at)
imports(id, org_id, file_name, rows, inserted, updated, skipped, warnings_json, created_at)
```

Índices obrigatórios: `students(org_id, status)`, `attendance(student_id, date)`,
`payments(student_id, status)`, `risk_scores(org_id, snapshot_date)`,
`actions(org_id, created_at)`.

## Motor de risco

Executado no seed e no `PUT /settings/weights`. Grava um snapshot em `risk_scores`
com data de hoje (substitui o snapshot do mesmo dia para a mesma org).

Seis sinais, cada um normalizado em 0..peso:

**1. `recency` — dias sem aparecer (peso 30)**
```
d = dias desde a última presença (ou desde joined_at se nunca veio)
points = 30 * clamp(d / 30, 0, 1)
```

**2. `frequency_drop` — queda de frequência (peso 25)**
```
baseline = média de visitas por 21 dias nos 90 dias anteriores a -21d
recente  = visitas nos últimos 21 dias
drop     = baseline > 0 ? clamp((baseline - recente) / baseline, 0, 1) : 0
points   = 25 * drop          (se histórico < 30 dias, points = 0)
```

**3. `payment` — atraso (peso 15)**
```
0 pontos  → nenhuma parcela vencida
10 pontos → 1 parcela vencida há <= 30 dias
15 pontos → 2+ parcelas vencidas ou qualquer parcela > 30 dias
```

**4. `tenure` — tempo de casa (peso 10)**
```
dias < 90 → 10 * (1 - dias/90)
dias >= 90 → 0
```

**5. `schedule_change` — instabilidade de horário (peso 10)**
```
matrícula encerrada nos últimos 21 dias ou aluno em 2+ turmas com < 60 dias → 10
```

**6. `assessment` — avaliação vencida (peso 10)**
```
nunca avaliado há mais de 90 dias, ou última avaliação > 120 dias → 10
```

**Multiplicador combo:** se `payment >= 10` **e** `drop > 0.4` → `×1.15`.

```
score = round(min(100, (soma) * multiplicador))
band  = score >= high(60) ? "high" : score >= mid(35) ? "mid" : "low"
```

**Valor em risco:**
```
high → plan_value_cents * 3
mid  → plan_value_cents * 2
low  → plan_value_cents * 1
```

**Roteiro (`script`)** é escolhido pelo motivo dominante (maior `points`):

| Motivo dominante | Roteiro base |
|---|---|
| recency | "Você era fiel à turma das {hora}. Aconteceu algo que te afastou? Essa semana o horário está mais livre." |
| frequency_drop | "Notei que você vinha {x}× por semana e caiu para {y}×. O que mudou? Consigo te encaixar em outro horário." |
| payment | "Sua mensalidade está em aberto desde {data}. Antes de virar negativação, vamos resolver juntos hoje?" |
| tenure | "Você começou há {n} dias. É justamente agora que a maioria trava. Vamos marcar sua avaliação e ajustar o plano?" |
| schedule_change | "Vi que você trocou de horário. Quer que eu te realoque numa turma que combine melhor com sua rotina?" |
| assessment | "Sua reavaliação está vencida há {n} dias. Sem ela, o plano perde efeito. Consigo te encaixar esta semana." |
| combo | "Percebi que você parou de vir e a mensalidade atrasou. Isso costuma ser sinal de rotina apertada, não de desistência. Como está sua semana?" |

## Motor de abordagem (contenção)

O `outreach.ts` é puro: recebe o contexto que a fila já carregou e devolve um plano de
contenção. Não consulta banco e não envia nada. A mesma função é usada pela fila, pela
ficha, pela página `/app/abordagem` e pelo e-mail de segunda.

Para cada motivo dominante existe um playbook com:

- **estratégia** e **ângulo** (por que este aluno, por que agora);
- **oferta operacional** (reencaixe, acordo de pagamento, reavaliação);
- **melhor horário**, derivado do dia/hora da turma principal;
- **objeções prováveis** com resposta curta;
- **follow-up** D+2, D+5 e D+7;
- **mensagem pronta** de WhatsApp e **roteiro de ligação**.

O telefone é normalizado para `55` + DDD + número (10 dígitos fixos ou 11 móveis).
DDD inválido, 0800 e quantidade errada de dígitos produzem `whatsappUrl: null`; a
interface mostra o botão desabilitado e mantém a ligação como canal.

**Limite de produto:** o sistema nunca dispara mensagem para o aluno. O link
`https://wa.me/<numero>?text=<mensagem>` apenas abre o WhatsApp do gestor com o texto
preenchido; o envio é um ato humano.

## Fila sem N+1

`loadQueueContext` carrega turma principal, última visita, frequência de 30 dias e última
ação de todos os alunos da página em quatro consultas com `IN (...)` e `ROW_NUMBER()`.
Antes, cada item da fila fazia 4–5 consultas; o dashboard com 40 candidatos chegava a
~180 idas ao banco. A fila continua ordenada por exposição e diversificada por motivo.

## Custo, bundle e entrega

- `compression()` comprime HTML/JSON acima de 1 kB; os assets com hash recebem
  `Cache-Control: public, max-age=31536000, immutable` e o `index.html` fica `no-cache`.
- As rotas do app usam `React.lazy` + `Suspense`. A landing não baixa Recharts; o chunk de
  gráficos (~397 kB) só entra quando uma tela que desenha gráfico é aberta. O entry inicial
  fica em ~102 kB e o vendor React em ~166 kB (antes: um único chunk de ~862 kB).
- A fila usa `loadQueueContext` em lote e o motor de abordagem é puro; não há chamada de
  rede/banco por aluno além das quatro consultas da página.
- O e-mail em modo prévia grava HTML/TXT no outbox local. Em produção, o Resend evita
  manter servidor de e-mail; `APP_URL` é a única configuração de link.

## Canais, follow-up e retorno

`actions.kind` inclui `whatsapp` desde a v4. Bancos antigos são migrados uma vez em
`migrateActionKinds()` (SQLite não altera CHECK): a tabela é reconstruída preservando as
linhas e os índices. O envio continua manual; o registro é explícito na ficha ou no card
de abordagem.

A UI deriva **follow-up** de `lastAction`: contato com desfecho diferente de `returned`/
`refused` e 2+ dias de idade. A aba Follow-up busca até 100 casos para não esconder
contatos antigos atrás do top 24 por exposição.

A página de Recuperação conta **alunos distintos** (não tentativas), compara conversão por
motivo e por canal e mostra o retorno do plano:

```
planCostCents  = monthlyFeeCents × dias / 30
paybackMultiple = recoveredValueCents / planCostCents
netValueCents  = recoveredValueCents - planCostCents
```

É uma leitura conservadora: valor mensal recuperado contra o custo do plano no período.

## Centro de problemas (antecipação)

O produto não é uma fila de alunos; é uma fila de **problemas** com evidência, janela,
impacto e ação. O e-mail é o ritual de segunda; a tela `/app/problemas` é a sala de
controle.

O motor cruza:

- **churn**: risco de evasão já calculado pelo scoring;
- **payment**: parcelas vencidas em aberto;
- **training**: `training_plans` sem atualização há 21+ dias ou ausente.

Cada aluno gera no máximo um problema. Se tiver mais de um sinal, `type = compound`.
O `impactCents` soma valor em risco + atraso; treino isolado usa o valor do plano para não
inflar a conta. A lista é diversificada por tipo e por janela (7/30/90 dias) para não
mostrar 24 casos de evasão e esconder cobrança/treino.

O `training_plans` é deliberadamente leve: o Farol lê data/status/instrutor e não prescreve
série. O limite de produto é ser camada de risco, não app de treino.

## Dados fictícios (seed)

Reprodutível com `SEED=20261126`. Duas organizações:

| | Academia Movimento | Idiomas Horizonte |
|---|---|---|
| Segmento | Academia | Escola |
| Cidade | Curitiba | Curitiba |
| Unidades | 2 | 1 |
| Alunos ativos | ~780 | ~520 |
| Modalidades/níveis | Musculação, Cross, Pilates, Natação | Inglês, Espanhol, Francês |
| Churn alvo | 5,8%–6,5% ao mês | 3,6%–4,4% ao mês |
| Histórico | 180 dias | 180 dias |

Regras de geração:

- Presença segue curva semanal (pico seg/qua/qui 18h–21h; manhã fraca), com queda
  gradual nas 3–4 semanas que antecedem o cancelamento.
- Alunos cancelados têm `cancelled_at` distribuído nos últimos 180 dias e motivo
  (`mudança`, `preço`, `rotina`, `lesão`, `insatisfação`, `conclusão`).
- **Perfis de risco nomeados** (`recency`, `frequency`, `combo` na faixa alta;
  `payment`, `lapsing` na média) garantem que a fila mostre motivos dominantes
  diferentes — sem isso, todo aluno de risco vira "atraso + sumiço" e o roteiro
  por motivo perde sentido.
- Pagamentos: 88% em dia; 8% atraso de 1 mês; 4% atraso de 2+ meses.
- Ações: ~90 registros nos últimos 30 dias, com `returned` em ~26%.
- Pelo menos 15 alunos em `high` por organização, com `value_at_risk_cents` > 0.

## Deploy (free tier)

- **Front**: `npm run build` → `web/dist` no Cloudflare Pages.
- **API**: Express não roda em Workers. Caminhos: (a) Fly.io/Render free, (b) migrar
  rotas para Hono em Worker, (c) Postgres no Supabase + API em VPS. O código já é
  SQL padrão e sem dependência de plataforma.
- **Banco**: SQLite local → Postgres gerenciado. `schema.sql` usa apenas tipos
  portáveis (`TEXT`, `INTEGER`); trocar `node:sqlite` por `pg` exige reescrever
  apenas `db/client.ts` e os placeholders `?` → `$1`.
