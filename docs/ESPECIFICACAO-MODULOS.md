# Especificação dos módulos — coleta, monitoramento e antecipação

> **Status:** especificação de produto e dados. Nada aqui está implementado.
> **Complementa:** `docs/PLANO-EXPANSAO.md`.
> **Objetivo:** definir, para cada domínio, o que é monitorado, de onde vem o dado, como o
> problema é detectado, como o impacto é calculado e qual ação fecha o ciclo.

---

## 0. Como ler

Cada módulo segue o mesmo formato:

1. **O que é** — a pergunta que o módulo responde.
2. **Dados** — modelo e campos necessários.
3. **Como colher** — CSV, formulário, QR code, derivado ou integração.
4. **Como monitorar** — detectores, regras, janelas e confiança.
5. **Impacto** — fórmula e método visível.
6. **Ação** — o que o gestor faz.
7. **Como medir** — métricas do módulo.
8. **Aceite** — o que precisa estar pronto para lançar.

---

## 1. Princípios de dados

### 1.1 Pirâmide de coleta

| Nível | Método | Esforço | Frescor | Quando usar |
|---|---|---|---|---|
| 0 | **Derivado** do que já existe | zero | diário/semanal | retenção, ocupação, equipe |
| 1 | **CSV** de onboarding e atualização | baixo | semanal/mensal | alunos, presença, pagamentos, avaliações, treinos, ativos, contratos |
| 2 | **Formulário manual** no app | baixo | sob demanda | avaliação, plano, manutenção, renegociação |
| 3 | **QR code** no equipamento | médio | tempo real | falhas, manutenção, status |
| 4 | **Integração/API** | alto | tempo real | ERP, app de treino, billing, CMMS |

Regra: **começar no nível 0 ou 1**. Integração só entra quando um cliente paga por ela ou
quando o volume justifica.

### 1.2 Matriz de dados por módulo

| Módulo | Dado mínimo | Dado ideal | Frescor | Coleta principal |
|---|---|---|---|---|
| Retenção | alunos, presença, pagamentos | avaliações, treinos, ações | diário/semanal | CSV + derivado |
| Ocupação | turmas, matrículas, presença | fila de espera | semanal | derivado |
| Treino | plano ativo, professor, atualização | prescrição semanal, próxima revisão | mensal | CSV + formulário |
| Reavaliação | data da última avaliação | próxima data, profissional, tipo | mensal | CSV + formulário |
| Equipamentos | nome, criticidade, preventiva | série, garantia, custo, uso | tempo real + mensal | formulário + QR |
| Recebíveis | vencimento, valor, status | forma, cartão, tentativa, acordo | semanal | CSV + formulário |
| Contratos | fornecedor, valor, fim | reajuste, aviso, SLA, documento | mensal | CSV + formulário |
| Equipe | ações, responsável, desfecho | metas, tempo de resposta | semanal | derivado |
| Reputação | NPS ou nota | comentário, reclamação | semanal | link/QR + CSV |

### 1.3 Qualidade e frescor

- **Obrigatório:** chave do aluno (e-mail ou ID externo), data, valor em centavos.
- **Deduplicação:** aluno por e-mail/ID; pagamento por `external_id` ou
  `(student_id, due_date, amount_cents)`; avaliação por `(student_id, date, type)`;
  equipamento por `serial` ou código interno; contrato por `(supplier, category, ends_at)`.
- **Normalização:** status do ERP → `paid | late | open`; datas → `YYYY-MM-DD`; moeda → cents.
- **Cobertura:** cada org vê `% com telefone`, `% com presença`, `% com pagamento`,
  `% com avaliação`, `% com plano`, `% de ativos com preventiva`, `% de contratos com fim`.
- **Gap visível:** se um detector não pode rodar por falta de dado, a UI mostra o gap em vez
  de esconder o problema.

### 1.4 Privacidade

- Treino e reavaliação guardam **datas, status e responsável**, não resultados, medidas,
  lesões ou prontuário.
- Equipamentos não guardam dado pessoal do aluno; o incidente guarda quem reportou, com
  base legal de operação.
- Recebíveis guardam dado financeiro necessário à cobrança; acesso por papel.
- Contratos guardam dado do fornecedor, não do aluno.
- Exportação e exclusão por aluno devem existir antes de vender para base real.

---

## 2. Modelo comum

### 2.1 Problema

```ts
interface Problem {
  id: string;
  domain: "retention" | "occupancy" | "training" | "team"
        | "equipment" | "receivables" | "contracts" | "reputation";
  code: string;                 // ex.: "preventive_overdue"
  typeLabel: string;
  subject: { kind: "student" | "class" | "unit" | "asset" | "contract" | "employee";
             id: string; label: string; href?: string };
  title: string;
  summary: string;
  predictedWindow: { label: string; start: string; end: string; days: number };
  confidence: "low" | "medium" | "high";
  impactCents: number;
  impactBreakdown: { label: string; cents: number; method: string }[];
  evidence: { code: string; label: string; detail: string; source?: string }[];
  actions: { title: string; owner: string; dueAt: string; kind: string }[];
  status: "open" | "monitoring" | "in_progress" | "resolved" | "dismissed";
  owner?: string;
  dueAt?: string;
  studentId: string | null;
  student: QueueItem | null;
  signals: string[];
}
```

### 2.2 Estado persistido

```sql
CREATE TABLE problem_states (
  id          TEXT PRIMARY KEY,
  org_id      TEXT NOT NULL,
  domain      TEXT NOT NULL,
  subject_type TEXT NOT NULL,
  subject_id  TEXT NOT NULL,
  code        TEXT NOT NULL,
  status      TEXT NOT NULL CHECK (status IN ('open','monitoring','in_progress','resolved','dismissed')),
  owner       TEXT,
  due_at      TEXT,
  note        TEXT,
  updated_at  TEXT NOT NULL,
  UNIQUE (org_id, domain, subject_type, subject_id, code)
);
```

O problema é calculado; o estado é persistido. Isso permite “resolvido”, “descartado” e
“em andamento” sem recalcular tudo.

### 2.3 Ações

- Adicionar `subject_type` e `subject_id` em `actions`.
- Manter `student_id` para retenção.
- Ampliar `kind`: `contact`, `payment`, `training`, `review`, `maintenance`,
  `schedule`, `renegotiate`, `assign`, `inspect`.
- Toda ação grava desfecho e data de retorno.

### 2.4 Fórmulas de impacto

| Método | Fórmula | Uso |
|---|---|---|
| `ticket_x_months` | `mensalidade × meses` | retenção, treino, reavaliação |
| `overdue_sum` | soma das parcelas vencidas | recebíveis |
| `vacancy_x_ticket` | `(capacidade - matriculados) × ticket × 4` | ocupação |
| `repair_plus_downtime` | `reparo estimado + dias parados × receita/dia` | equipamentos |
| `contract_annual` | `valor mensal × 12` | contratos |
| `price_gap` | `(novo valor - valor atual) × 12` | reajuste |
| `unowned_risk` | soma do valor em risco sem dono | equipe |

Regras:

- O card nunca mostra só o número. Mostra o método (“3 mensalidades”, “4 semanas de
  vaga”, “reparo estimado”).
- Se o dado para a fórmula não existe, o impacto é `null` e a UI diz “não estimado”.
- Não somar o mesmo risco duas vezes. Aluno com evasão + treino + avaliação vira **um**
  problema de retenção com sinais, não três impactos somados.

---

## 3. Retenção — core

### O que é

Quem vai cancelar, quando e por quê. Já existe.

### Dados

`students`, `attendance`, `payments`, `enrollments`, `assessments`, `training_plans`,
`actions`.

### Como colher

- CSV de alunos, presença e pagamentos no onboarding.
- Atualização semanal de presença e pagamentos.
- Ações registradas no app.

### Como monitorar

| Código | Regra | Janela | Confiança | Evidência | Impacto | Ação |
|---|---|---|---|---|---|---|
| `churn_high` | score ≥ limiar alto | 7 | alta | motivos do score | 3× mensalidade | contato |
| `payment_overdue` | 2+ parcelas ou atraso > 15d | 7 | alta | parcelas, valor, data | valor em atraso | negociar |
| `training_stale` | plano > 90d ou ausente | 30 | média | última atualização | 3× mensalidade | revisar |
| `assessment_overdue` | última avaliação > 120d | 30 | média | data | 2× mensalidade | agendar |
| `followup_overdue` | contato sem retorno > 5d | 7 | média | última ação | 2× mensalidade | retomar |
| `compound` | 2+ sinais | 7 | alta | sinais combinados | breakdown | conversa única |

### Aceite

- 43 checks de `qa` passando.
- Metodologia do valor em risco visível.
- Um problema por aluno.
- Follow-up com data explícita.

---

## 4. Ocupação — Pro v1

### O que é

Onde a academia perde receita por hora/aula: turma vazia, no-show, fila em um horário e
vaga em outro, aluno sem turma.

### Dados

`classes`, `enrollments`, `attendance`, `class_waitlist`.

```sql
CREATE TABLE class_waitlist (
  id         TEXT PRIMARY KEY,
  org_id     TEXT NOT NULL,
  class_id   TEXT NOT NULL REFERENCES classes(id),
  student_id TEXT NOT NULL REFERENCES students(id),
  created_at TEXT NOT NULL,
  status     TEXT NOT NULL DEFAULT 'waiting',
  UNIQUE (class_id, student_id)
);
```

### Como colher

- **Derivado:** turmas, matrículas e presença já existem.
- **Fila:** formulário manual ou CSV (`turma, email, nome, data_entrada`).
- **Frequência:** semanal; no-show diário.

### Como monitorar

| Código | Regra | Janela | Confiança | Evidência | Impacto | Ação |
|---|---|---|---|---|---|---|
| `class_underfilled` | ocupação < 40% por 3 semanas | 30 | alta | matriculados/capacidade | `(capacidade - matriculados) × ticket × 4` | fundir/remanejar |
| `class_waitlist_mismatch` | fila em A e vaga em B no mesmo dia ±2h | 7 | média | fila e vaga | vaga × ticket × 4 | mover alunos |
| `class_no_show` | no-show > 30% em 4 semanas | 30 | média | presenças/faltas | faltas × ticket | confirmar |
| `student_without_class` | ativo sem turma > 14d | 7 | alta | matrícula | 1× ticket | alocar |
| `schedule_conflict` | 2 turmas no mesmo horário | 7 | alta | turmas | não estimado | corrigir |
| `instructor_overload` | > N alunos por professor | 30 | baixa | contagem | não estimado | redistribuir |

### Como medir

Ocupação média, no-show, receita por hora, alunos sem turma, tempo para preencher vaga.

### Aceite

3 detectores no seed; nenhum falso positivo em turma cheia; impacto explicado; seção no
e-mail.

---

## 5. Treino — Pro v2

### O que é

O Farol **não prescreve treino**. Ele monitora se o aluno tem plano ativo, recente, com
professor responsável e aderência compatível com o prescrito. É um sinal de percepção de
valor e de risco de evasão.

### Dados

Estender `training_plans`:

```sql
ALTER TABLE training_plans ADD COLUMN org_id TEXT;
ALTER TABLE training_plans ADD COLUMN started_at TEXT;
ALTER TABLE training_plans ADD COLUMN next_review_at TEXT;
ALTER TABLE training_plans ADD COLUMN prescribed_sessions_per_week INTEGER;
ALTER TABLE training_plans ADD COLUMN source TEXT NOT NULL DEFAULT 'seed';
ALTER TABLE training_plans ADD COLUMN external_id TEXT;
```

- `status`: `active | stale`. Ausência de linha significa “sem plano”.
- `instructor`: professor responsável.
- `prescribed_sessions_per_week`: prescrição; usado para aderência.
- `next_review_at`: próxima revisão.
- `source`: `seed | csv | manual | integration`.
- `external_id`: idempotência com o app de treino.

### Como colher

**CSV mensal ou por atualização:**

```csv
email,nome,professor,status,prescrito_por_semana,inicio,ultima_atualizacao,proxima_revisao
marina@exemplo.com,Marina Sampaio,Carla,active,3,2026-01-10,2026-03-02,2026-06-02
```

**Formulário manual:** na ficha do aluno, botão “Atualizar plano” com professor, data,
prescrição semanal e próxima revisão.

**Integração:** exportação do app de treino (MFIT, Tecnofit, Trainerize etc.) por CSV ou
API. Não é pré-requisito.

**Frequência:** mensal; ou sempre que o professor atualizar o plano.

### Como monitorar

| Código | Regra | Janela | Confiança | Evidência | Impacto | Ação |
|---|---|---|---|---|---|---|
| `plan_missing` | sem plano ativo e matrícula > 14d | 7 | alta | ausência | 3× mensalidade | criar plano |
| `plan_stale` | `updated_at` > 90d | 30 | alta | última atualização | 3× mensalidade | revisar |
| `plan_review_due` | `next_review_at` ≤ hoje+7 | 7 | média | data | 2× mensalidade | agendar |
| `adherence_low` | presença < 60% do prescrito por 3 semanas | 30 | média | prescrito vs real | 3× mensalidade | contato |
| `post_pause_no_plan` | voltou após 30d sem plano novo | 7 | alta | retorno e plano | 3× mensalidade | reavaliar |
| `instructor_backlog` | > 10 alunos vencidos por professor | 30 | baixa | contagem | não estimado | redistribuir |

**Aderência:**

```
esperado = prescribed_sessions_per_week × 3
real = presenças nos últimos 21 dias
aderência = real / esperado
```

Se `esperado = 0`, o detector não roda.

### Como agir

- Agendar revisão com o professor.
- Atribuir professor.
- Registrar atualização do plano.
- Enviar mensagem manual pelo WhatsApp.

### Como medir

% de alunos com plano ativo, % de planos atualizados em 90d, aderência média, alunos por
professor, retenção de quem teve revisão vs quem não teve.

### Aceite

3 detectores no seed; CSV importado; atualização manual; visão por professor; nenhum dado
de saúde armazenado.

---

## 6. Reavaliação — Pro v2

### O que é

A reavaliação física periódica é um ritual de retenção e de qualidade percebida. O Farol
monitora quem está sem avaliação, com avaliação vencida ou voltando sem reavaliação.

### Dados

Estender `assessments`:

```sql
ALTER TABLE assessments ADD COLUMN org_id TEXT;
ALTER TABLE assessments ADD COLUMN professional TEXT;
ALTER TABLE assessments ADD COLUMN next_due_at TEXT;
ALTER TABLE assessments ADD COLUMN source TEXT NOT NULL DEFAULT 'seed';
ALTER TABLE assessments ADD COLUMN external_id TEXT;
```

- `type`: `initial | periodic | return | other`. Não guardar resultado.
- `professional`: quem realizou.
- `next_due_at`: próxima data; se ausente, calcular `date + 120 dias`.

### Como colher

**CSV mensal:**

```csv
email,nome,data,tipo,profissional,proxima_data
rafael@exemplo.com,Rafael Toledo,2026-01-15,periodic,Carla,2026-05-15
```

**Formulário manual:** “Registrar avaliação” na ficha, com data, tipo, profissional e
próxima data.

**Integração:** sistema de avaliação física, se existir.

**Frequência:** mensal; ou no dia da avaliação.

### Como monitorar

| Código | Regra | Janela | Confiança | Evidência | Impacto | Ação |
|---|---|---|---|---|---|---|
| `assessment_missing` | sem avaliação e matrícula > 90d | 30 | alta | ausência | 2× mensalidade | agendar |
| `assessment_overdue` | última > 120d | 30 | alta | data | 2× mensalidade | agendar |
| `assessment_due_soon` | `next_due_at` ≤ hoje+7 | 7 | média | data | 1× mensalidade | agendar |
| `return_without_assessment` | voltou após 30d sem avaliação | 7 | alta | retorno e avaliação | 3× mensalidade | reavaliar |
| `professional_backlog` | > 10 vencidos por profissional | 30 | baixa | contagem | não estimado | redistribuir |

### Como agir

- Agendar avaliação.
- Atribuir profissional.
- Registrar avaliação realizada.
- Enviar mensagem manual.

### Como medir

% de alunos avaliados nos últimos 120d, tempo médio desde a última avaliação, avaliações
por profissional, retenção de avaliados vs não avaliados.

### Aceite

3 detectores; registro manual; CSV; visão por profissional; nenhum dado de saúde.

---

## 7. Equipamentos — Operação

### O que é

Cadastro de ativos, preventiva, falhas, tempo parado e custo. O Farol antecipa a falha e
liga a indisponibilidade ao impacto no aluno.

### Dados

```sql
CREATE TABLE equipment (
  id                    TEXT PRIMARY KEY,
  org_id                TEXT NOT NULL REFERENCES organizations(id),
  unit_id               TEXT NOT NULL REFERENCES units(id),
  name                  TEXT NOT NULL,
  category              TEXT NOT NULL,          -- esteira, musculação, cardio...
  brand                 TEXT,
  model                 TEXT,
  serial                TEXT,
  purchased_at          TEXT,
  warranty_until        TEXT,
  supplier              TEXT,
  criticality           TEXT NOT NULL CHECK (criticality IN ('low','medium','high')),
  replacement_value_cents INTEGER NOT NULL DEFAULT 0,
  status                TEXT NOT NULL CHECK (status IN ('active','maintenance','down','retired')),
  usage_hours           REAL,
  usage_updated_at      TEXT,
  qr_token              TEXT NOT NULL UNIQUE,
  created_at            TEXT NOT NULL,
  updated_at            TEXT NOT NULL
);

CREATE TABLE maintenance_plans (
  id                    TEXT PRIMARY KEY,
  org_id                TEXT NOT NULL,
  equipment_id          TEXT NOT NULL REFERENCES equipment(id),
  interval_days         INTEGER,
  interval_usage_hours  INTEGER,
  checklist_json        TEXT,
  responsible           TEXT,
  last_done_at          TEXT,
  next_due_at           TEXT,
  active                INTEGER NOT NULL DEFAULT 1,
  created_at            TEXT NOT NULL,
  updated_at            TEXT NOT NULL
);

CREATE TABLE maintenance_events (
  id            TEXT PRIMARY KEY,
  org_id        TEXT NOT NULL,
  equipment_id  TEXT NOT NULL REFERENCES equipment(id),
  kind          TEXT NOT NULL CHECK (kind IN ('preventive','corrective','inspection')),
  status        TEXT NOT NULL CHECK (status IN ('scheduled','in_progress','done','cancelled')),
  scheduled_at  TEXT,
  started_at    TEXT,
  finished_at   TEXT,
  cost_cents    INTEGER NOT NULL DEFAULT 0,
  supplier      TEXT,
  notes         TEXT,
  source        TEXT NOT NULL DEFAULT 'manual',
  created_at    TEXT NOT NULL
);

CREATE TABLE equipment_incidents (
  id           TEXT PRIMARY KEY,
  org_id       TEXT NOT NULL,
  equipment_id TEXT NOT NULL REFERENCES equipment(id),
  reported_at  TEXT NOT NULL,
  reported_by  TEXT,
  description  TEXT NOT NULL,
  severity     TEXT NOT NULL CHECK (severity IN ('low','medium','high')),
  status       TEXT NOT NULL CHECK (status IN ('open','resolved')),
  resolved_at  TEXT
);
```

### Como colher

**1. Cadastro inicial (CSV ou formulário):**

```csv
unidade,nome,categoria,marca,modelo,serie,compra,garantia,fornecedor,criticidade,valor_reposicao,intervalo_dias,responsavel
Centro,Esteira 3,cardio,Movement,RT250,SN123,2023-05-10,2026-05-10,Fornecedor X,high,1800000,90,João
```

**2. QR code:**

- O sistema gera um `qr_token` por ativo.
- Imprime etiqueta PDF com QR.
- Ao escanear, abre uma página mobile:
  - reportar falha;
  - registrar manutenção;
  - ver histórico;
  - ver status.
- Não exige instalar app.

**3. Preventiva:**

- Formulário define intervalo em dias e/ou horas de uso, checklist e responsável.
- `next_due_at` é calculado a partir de `last_done_at`.

**4. Uso:**

- Para ativos críticos (esteira, ergômetro), leitura mensal de horas.
- Para musculação, intervalo por tempo é suficiente.

**5. Falhas e manutenção:**

- Recepção/professor reporta pelo QR.
- Gestor registra custo e fornecedor ao concluir.
- Fornecedor pode receber link de atualização no futuro.

**6. Integração:**

- CMMS/portal de fornecedor no futuro. Não é pré-requisito.

**Frequência:** cadastro uma vez; incidentes em tempo real; preventiva mensal; custos
mensais.

### Como monitorar

| Código | Regra | Janela | Confiança | Evidência | Impacto | Ação |
|---|---|---|---|---|---|---|
| `preventive_overdue` | `next_due_at` < hoje ou uso ≥ intervalo | 7 | alta | data/uso | último custo ou 15% do valor | agendar |
| `preventive_due_soon` | `next_due_at` ≤ hoje+7 | 7 | média | data | não estimado | agendar |
| `recurring_failure` | 3+ corretivas em 90d | 30 | alta | eventos | custo + downtime | revisar/trocar |
| `asset_down` | status `down` há > 48h | 7 | alta | início | receita/dia + reparo | abrir OS |
| `repair_vs_replace` | custo 12m > 40% do valor | 90 | média | custos | valor de reposição | avaliar troca |
| `warranty_expiring` | garantia ≤ 30d | 30 | média | data | não estimado | registrar |
| `critical_no_plan` | crítico sem plano ativo | 30 | alta | criticidade | 10% do valor (provisão) | criar plano |
| `incident_open` | incidente aberto > 24h | 7 | alta | abertura | downtime | resolver |

**Receita por dia parado:**

```
receita_dia = receita_mensal_da_unidade / 30
```

Se a org não informar, o impacto mostra apenas o reparo e marca “receita não estimada”.

### Como agir

- Abrir OS (`maintenance_event`).
- Chamar fornecedor.
- Retirar de uso (`status = down`).
- Agendar preventiva.
- Comprar peça ou avaliar troca.
- Avisar alunos afetados (manual, via WhatsApp).

### Como medir

% de ativos com plano, % de preventivas em dia, horas paradas, custo de manutenção por
ativo, reparos evitados, equipamentos trocados, satisfação com disponibilidade.

### Aceite

10 ativos cadastrados; 5 QR codes impressos; 3 planos de preventiva; 1 incidente
registrado; 3 tipos de problema; 5 design partners.

---

## 8. Recebíveis — Operação

### O que é

Antecipar perda de caixa: atraso, cartão recusado, acordo quebrado, plano anual vencendo,
reajuste não aplicado. **Não é contabilidade, cobrança ou conciliação.**

### Dados

Estender `payments`:

```sql
ALTER TABLE payments ADD COLUMN org_id TEXT;
ALTER TABLE payments ADD COLUMN method TEXT;          -- pix, card, boleto, cash
ALTER TABLE payments ADD COLUMN external_id TEXT;
ALTER TABLE payments ADD COLUMN source TEXT NOT NULL DEFAULT 'seed';
```

Tentar não alterar o CHECK de `status`. Para falhas e chargebacks, usar:

```sql
CREATE TABLE payment_attempts (
  id           TEXT PRIMARY KEY,
  org_id       TEXT NOT NULL,
  payment_id   TEXT NOT NULL REFERENCES payments(id),
  attempted_at TEXT NOT NULL,
  result       TEXT NOT NULL CHECK (result IN ('success','failed','chargeback')),
  reason       TEXT,
  external_id  TEXT
);

CREATE TABLE student_contracts (
  id                TEXT PRIMARY KEY,
  org_id            TEXT NOT NULL,
  student_id        TEXT NOT NULL REFERENCES students(id),
  plan_name         TEXT NOT NULL,
  monthly_value_cents INTEGER NOT NULL,
  started_at        TEXT NOT NULL,
  ends_at           TEXT,
  billing_method    TEXT,
  card_status       TEXT,
  card_expiry       TEXT,
  next_adjustment_at TEXT,
  adjustment_index  TEXT,
  status            TEXT NOT NULL DEFAULT 'active',
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL
);

CREATE TABLE renegotiations (
  id                   TEXT PRIMARY KEY,
  org_id               TEXT NOT NULL,
  student_id           TEXT NOT NULL REFERENCES students(id),
  original_amount_cents INTEGER NOT NULL,
  agreed_amount_cents  INTEGER NOT NULL,
  installments         INTEGER NOT NULL,
  first_due_date       TEXT NOT NULL,
  status               TEXT NOT NULL CHECK (status IN ('active','broken','completed')),
  created_at           TEXT NOT NULL,
  updated_at           TEXT NOT NULL
);
```

### Como colher

**CSV semanal:**

```csv
email,nome,vencimento,pago_em,valor,status,forma,cartao_status,validade_cartao,id_externo
marina@exemplo.com,Marina Sampaio,2026-11-10,,149.90,open,card,active,2028-05,ERP-123
```

**Formulário manual:** marcar pago, registrar acordo, atualizar cartão.

**Integração:** ERP/billing (Asaas, Stripe, IUGU, Pacto, Evo) no futuro.

**Frequência:** semanal; diário para cartão recusado e atraso crítico.

### Como monitorar

| Código | Regra | Janela | Confiança | Evidência | Impacto | Ação |
|---|---|---|---|---|---|---|
| `payment_overdue` | 2+ parcelas ou atraso > 15d | 7 | alta | parcelas | valor em atraso | negociar |
| `payment_due_soon` | vence em 3d e não pago | 7 | média | parcela | valor | lembrar |
| `card_failed` | tentativa falhou | 7 | alta | tentativa | próxima fatura | atualizar |
| `card_expiring` | cartão vence ≤ 30d | 30 | média | validade | próxima fatura | atualizar |
| `renegotiation_broken` | parcela do acordo atrasada > 5d | 7 | alta | acordo | valor do acordo | retomar |
| `annual_expiring` | contrato anual vence ≤ 30d | 30 | alta | data | valor anual | renovar |
| `price_not_applied` | reajuste vencido e valor igual | 30 | média | data/valor | diferença × 12 | aplicar |
| `chargeback` | contestação aberta | 7 | alta | evento | valor | responder |

### Como agir

- Contatar o aluno (WhatsApp manual).
- Renegociar.
- Atualizar cartão.
- Registrar acordo e acompanhar parcelas.
- Aplicar reajuste.

### Como medir

Inadimplência, recuperação de atraso, acordos cumpridos, cartões atualizados, receita
anual renovada, reajustes aplicados.

### Aceite

3 detectores no seed; CSV; acordo manual; nenhuma escrita financeira; nenhum boleto.

---

## 9. Contratos — Operação

### O que é

Monitorar contratos com fornecedores para evitar renovação automática indesejada,
reajuste acima do esperado e perda de prazo de cancelamento. É prevenção de custo, não
gestão jurídica.

### Dados

```sql
CREATE TABLE supplier_contracts (
  id                  TEXT PRIMARY KEY,
  org_id              TEXT NOT NULL REFERENCES organizations(id),
  unit_id             TEXT REFERENCES units(id),
  supplier            TEXT NOT NULL,
  category            TEXT NOT NULL,      -- manutenção, software, aluguel, limpeza...
  monthly_value_cents INTEGER NOT NULL,
  started_at          TEXT,
  ends_at             TEXT,
  auto_renew          INTEGER NOT NULL DEFAULT 0,
  notice_days         INTEGER NOT NULL DEFAULT 30,
  next_adjustment_at  TEXT,
  adjustment_index    TEXT,
  document_url        TEXT,
  status              TEXT NOT NULL DEFAULT 'active'
                      CHECK (status IN ('active','expiring','cancelled','expired')),
  created_at          TEXT NOT NULL,
  updated_at          TEXT NOT NULL
);
```

### Como colher

**CSV mensal ou no cadastro:**

```csv
fornecedor,categoria,unidade,valor_mensal,inicio,fim,renovacao_automatica,aviso_previo_dias,proximo_reajuste,indice,documento
Fornecedor X,manutenção,Centro,1200.00,2025-01-01,2027-01-01,true,30,2027-01-01,IPCA,https://...
```

**Formulário manual:** cadastro com valor, datas, aviso e link do documento.

**Frequência:** mensal ou na renovação.

### Como monitorar

| Código | Regra | Janela | Confiança | Evidência | Impacto | Ação |
|---|---|---|---|---|---|---|
| `auto_renewal_soon` | renovação automática e fim ≤ 30d | 30 | alta | data | valor × 12 | renegociar |
| `notice_window` | dentro do aviso prévio | 7 | alta | data | valor × 12 | decidir |
| `price_adjustment_soon` | reajuste ≤ 30d | 30 | média | data | valor × % × 12 | negociar |
| `contract_expired` | fim < hoje e ativo | 7 | alta | data | valor × 12 | regularizar |
| `sla_breach` | SLA estourado | 30 | média | medição | não estimado | cobrar |
| `duplicate_supplier` | 2+ contratos na mesma categoria | 90 | baixa | lista | economia estimada | consolidar |

### Como agir

- Renegociar.
- Cancelar dentro do prazo.
- Renovar com desconto.
- Pedir proposta.
- Anexar documento.

### Como medir

Contratos com aviso vencido, economia renegociada, reajustes acima do índice, contratos
duplicados, custo fixo mensal.

### Aceite

10 contratos cadastrados; 3 detectores; CSV; nenhum pagamento executado.

---

## 10. Equipe — Pro v1

### O que é

Monitorar a execução da rotina de retenção por pessoa: quem tem aluno sem dono, quem
deixou follow-up vencer, quem está sobrecarregado.

### Dados

`actions`, `created_by`, `outcome`, `returned_at`, risco do aluno, usuários e papéis.

### Como colher

- Derivado das ações registradas no app.
- Usuários e papéis no cadastro.
- Meta semanal por pessoa ou por unidade.

### Como monitorar

| Código | Regra | Janela | Confiança | Evidência | Impacto | Ação |
|---|---|---|---|---|---|---|
| `student_without_owner` | alto risco sem dono | 7 | alta | aluno | valor em risco | atribuir |
| `followup_overdue` | sem retorno > 5d | 7 | alta | ação | valor em risco | retomar |
| `low_contact_volume` | < meta semanal | 7 | média | contagem | não estimado | cobrar |
| `slow_response` | 1º contato > 48h | 7 | média | tempo | valor em risco | alertar |
| `uneven_load` | > 60% em uma pessoa | 30 | baixa | distribuição | não estimado | redistribuir |

### Aceite

Auth real, papéis, dashboard por pessoa, nenhuma gamificação tóxica.

---

## 11. Reputação — opcional

### O que é

Antecipar detrator e reclamação antes de virar avaliação pública negativa.

### Dados

`nps_responses`, avaliações, reclamações.

```sql
CREATE TABLE nps_responses (
  id         TEXT PRIMARY KEY,
  org_id     TEXT NOT NULL,
  student_id TEXT REFERENCES students(id),
  score      INTEGER NOT NULL CHECK (score BETWEEN 0 AND 10),
  comment    TEXT,
  source     TEXT NOT NULL DEFAULT 'link',
  created_at TEXT NOT NULL
);
```

### Como colher

- Link ou QR code na recepção.
- CSV de respostas.
- Avaliações públicas via API/planilha no futuro.

### Como monitorar

| Código | Regra | Janela | Confiança | Impacto | Ação |
|---|---|---|---|---|---|
| `detractor` | NPS ≤ 6 | 7 | alta | 3× mensalidade | recuperar |
| `negative_review` | nota ≤ 2 | 7 | alta | 3× mensalidade | responder |
| `recurring_complaint` | 2+ em 30d | 30 | média | 3× mensalidade | resolver |

### Aceite

Link de pesquisa, painel simples, sem scraping frágil no MVP.

---

## 12. Orquestração

### 12.1 Quando cada domínio roda

| Frequência | Domínios | Motivo |
|---|---|---|
| Diário 5h | recebíveis, equipamentos (incidentes), reavaliação (vencendo), follow-up | ação no mesmo dia |
| Semanal segunda 5h | retenção, ocupação, treino, equipe | briefing da semana |
| Mensal dia 1 | contratos, treino, reavaliação, custo de equipamentos | revisão gerencial |
| No import | domínios afetados | atualização imediata |
| No QR code | equipamentos | tempo real |
| Na ação | domínio do problema | fecha o ciclo |

### 12.2 Pipeline

```
1. carregar contexto da org (mapas)
2. rodar detectores habilitados
3. normalizar candidatos
4. deduplicar por sujeito + domínio
5. calcular impacto com breakdown
6. aplicar estado persistido (resolvido/descartado)
7. priorizar por impacto × confiança × urgência
8. limitar a 24 problemas visíveis
9. gerar resumo por domínio
10. persistir snapshot se habilitado
```

### 12.3 Deduplicação

- **Retenção:** um problema por aluno; sinais combinados viram `compound`.
- **Ocupação:** um problema por turma; vaga + no-show combinam.
- **Treino/reavaliação:** um problema por aluno; plano + avaliação combinam.
- **Equipamentos:** um problema por ativo; preventiva + falha combinam.
- **Recebíveis:** um problema por aluno/contrato.
- **Contratos:** um problema por contrato.
- **Equipe:** um problema por pessoa ou por aluno sem dono.

### 12.4 Prioridade

```
prioridade = impacto × fator_confiança / urgência
fator_confiança = high 1.2 | medium 1.0 | low 0.8
urgência = max(1, dias_janela)
```

Ajustar com diversidade: não deixar todos os problemas de um domínio ocuparem a lista.

---

## 13. Onboarding de dados

### 13.1 Passo a passo

1. **Kickoff (30 min):** sistemas usados, quem exporta, qual a frequência.
2. **Checklist de dados:** uma página com os campos obrigatórios por módulo.
3. **Templates CSV:** um por entidade.
4. **Importação:** upload, mapeamento manual, preview, commit.
5. **Relatório de cobertura:** o que entrou, o que faltou, o que impede qual detector.
6. **QR codes:** imprimir para os 10 ativos críticos.
7. **Treinamento de 30 min:** rotina semanal e registro de ação.
8. **Primeira varredura:** rodar o motor e revisar os 10 primeiros problemas com o cliente.

### 13.2 Templates

**Alunos**
```csv
nome,email,telefone,plano,valor,entrada,status,unidade
```

**Presença**
```csv
email,data,turma,presente
```

**Pagamentos**
```csv
email,vencimento,pago_em,valor,status,forma,id_externo
```

**Avaliações**
```csv
email,data,tipo,profissional,proxima_data
```

**Treinos**
```csv
email,professor,status,prescrito_por_semana,inicio,ultima_atualizacao,proxima_revisao
```

**Equipamentos**
```csv
unidade,nome,categoria,marca,modelo,serie,compra,garantia,fornecedor,criticidade,valor_reposicao,intervalo_dias,responsavel
```

**Contratos**
```csv
fornecedor,categoria,unidade,valor_mensal,inicio,fim,renovacao_automatica,aviso_previo_dias,proximo_reajuste,indice,documento
```

### 13.3 Cobertura mínima para lançar

- 80% dos alunos com e-mail e telefone.
- 70% com presença nos últimos 30 dias.
- 70% com pagamento nos últimos 60 dias.
- 50% com avaliação ou plano (para os módulos de treino).
- 10 ativos com preventiva (para equipamentos).
- 10 contratos com fim ou reajuste (para contratos).

Abaixo disso, o módulo aparece como “dados insuficientes” com o que falta.

---

## 14. Integrações

### 14.1 Ordem de prioridade

1. CSV.
2. API do ERP de academia (quando o cliente pedir e pagar).
3. App de treino.
4. Billing.
5. CMMS/fornecedor.

### 14.2 Contrato do conector

```ts
interface Connector {
  id: string;
  entity: "students" | "attendance" | "payments" | "assessments"
        | "training_plans" | "equipment" | "contracts";
  fetchSince(cursor: string | null): Promise<RawRecord[]>;
  map(record: RawRecord): MappedRecord;
}
```

- `external_id` é obrigatório para idempotência.
- `source` registra a origem.
- Erros por linha não derrubam o lote; entram no relatório.

### 14.3 O que não integrar no MVP

- Catraca em tempo real.
- WhatsApp Cloud API.
- CMMS completo.
- Contabilidade.

---

## 15. Critérios de aceite por módulo

| Módulo | Dados | Detectores | Ação | UI | Teste |
|---|---|---|---|---|---|
| Retenção | CSV + derivado | 6 | contato/pagamento/treino | ficha + central | 43 checks |
| Ocupação | derivado + fila | 6 | remanejar/fundir | turma + central | 3 no seed |
| Treino | CSV + manual | 6 | revisar/atribuir | ficha + professor | 3 no seed |
| Reavaliação | CSV + manual | 5 | agendar/registrar | ficha + profissional | 3 no seed |
| Equipamentos | CSV + QR | 8 | OS/preventiva | ativo + mobile | 3 no seed |
| Recebíveis | CSV + manual | 8 | negociar/atualizar | ficha + central | 3 no seed |
| Contratos | CSV + manual | 6 | renegociar/cancelar | lista + calendário | 3 no seed |
| Equipe | derivado | 5 | atribuir/escalar | dashboard | 3 no seed |
| Reputação | link + CSV | 3 | recuperar/responder | painel | 2 no seed |

Cada detector precisa de um teste determinístico com banco temporário, como já acontece
em `qa:scheduler`.

---

## 16. Roadmap de implementação

| Fase | O que entra | Dependência |
|---|---|---|
| 0 | `Problem.domain`, `problem_states`, ações genéricas, import v2, auth/papéis | nada |
| 1 | Ocupação + Equipe | fase 0 |
| 2 | Treino + Reavaliação | fase 0 |
| 3 | Equipamentos + QR code | fase 0; cadastro de ativos |
| 4 | Recebíveis + Contratos | fase 0; CSV financeiro |
| 5 | Reputação | fase 1–4 |

Ordem comercial: **Ocupação → Treino → Equipamentos → Recebíveis/Contratos**.
Ordem técnica: **fase 0 → ocupação → treino → equipamentos → financeiro**.

---

## 17. Resumo executivo

- **Retenção** já existe; o foco é explicar o impacto e fechar o follow-up.
- **Ocupação** é o quick win: dado existente, ticket médio, entrega rápida.
- **Treino e reavaliação** são o meio-termo: dado parcial, alto valor de retenção, sem
  virar app de treino.
- **Equipamentos** é o maior ticket e o maior esforço: exige cadastro, QR code e adoção.
- **Recebíveis e contratos** são alertas de custo e caixa; nunca contabilidade.
- **Equipe** é execução; depende de auth real.
- O motor é o mesmo; o que muda é o sujeito, a evidência e a ação.
