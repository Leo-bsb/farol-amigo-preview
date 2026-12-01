# Plano de expansão — Farol Amigo como motor de problemas

> **Status:** proposta de produto e arquitetura. Nada aqui está implementado.
> **Escopo:** evoluir o centro de problemas de "risco de aluno" para "problemas da academia".
> **Relação com outros docs:** complementa `docs/PLANO-SAAS.md`; não substitui as decisões de
> `docs/DECISIONS.md`.

---

## 0. Status da execução (2026-11-28)

Implementado nesta rodada:

- contrato multi-domínio, `shared/modules.ts`, schema, migração e seed de operação;
- motor em `server/src/problems/` com detectores de retenção, ocupação, treino,
  equipe, equipamentos, recebíveis e contratos;
- rotas `/problems?domain=`, `/modules` e `POST /problems/:id/state`;
- central com filtro por domínio, módulos bloqueados por plano, impacto detalhado e
  botões resolver/descartar;
- e-mail priorizando retenção e identificando o domínio dos demais problemas;
- **Pro v2**: serviço, rotas e página de treino/reavaliação, com upsert de plano e
  registro de avaliação;
- **Financeiro**: recebíveis, acordos, CRUD de contratos e página `/app/financeiro`;
- **Asaas**: checkout mock/real, webhook idempotente e card de cobrança em Ajustes;
- **Deploy**: Dockerfile, Fly, Cloudflare Pages, `build:pages`, `qa:static`, CI;
- testes `qa:problems` (17), `qa:training` (13), `qa:finance` (11), `qa:billing` (9)
  e smoke com 51 checks.

Ainda parcial ou fora desta rodada:

- CRUD/tela de equipamentos e QR code (o seed demonstra o motor);
- importação v2 com mapeamento manual e histórico de presença/pagamento;
- auth real, papéis e metas de equipe;
- reputação/NPS e compliance;
- páginas de detalhe para turma/ativo/contrato;
- Asaas real validado em sandbox (o modo mock está pronto).

Evidências: `docs/QA-2026-11-28.md`.

## 1. Tese

O Farol não deve virar um ERP com módulos desconexos. O ativo é o **motor de problemas**:

```
ingerir → detectar → priorizar → agir → medir → aprender
```

Cada problema precisa de seis coisas:

1. **sujeito** (aluno, turma, ativo, contrato, funcionário);
2. **evidência** (o que sustenta a previsão);
3. **janela** (7, 30 ou 90 dias);
4. **impacto** (R$ em jogo ou custo evitado, com fórmula visível);
5. **ação** (o que fazer, quem faz, até quando);
6. **resultado** (resolvido, recuperado, evitado).

O Essencial responde: **"quem eu ligo hoje?"**
O Pro responde: **"o que mais está me custando dinheiro e eu não estou vendo?"**

A expansão é de **catálogo de problemas**, não de telas. Um domínio novo é um pack de
detectores, não um novo backend.

---

## 2. O que muda e o que não muda

### Muda

- O modelo `Problem` ganha `domain` e sujeitos além de aluno.
- O motor deixa de ser um serviço único (`services/problems.ts`) e vira um registro de
  detectores.
- A tela `/app/problemas` ganha filtros por domínio.
- O e-mail de segunda ganha seções por domínio.
- O plano comercial ganha módulos e entitlements.
- Novas tabelas para equipamentos, contratos e (opcional) NPS.

### Não muda

- O produto não envia mensagem ao aluno.
- O motor é determinístico e explicável; nada de ML caixa-preta.
- A rotina continua curta: 15 minutos por semana.
- O núcleo de retenção continua sendo o produto principal.
- Um aluno continua aparecendo uma vez só (deduplicação por sujeito).
- O contrato de API continua em `shared/contracts.ts`.

---

## 3. Contrato do problema

Evolução proposta de `shared/contracts.ts`:

```ts
export type ProblemDomain =
  | "retention"
  | "occupancy"
  | "training"
  | "team"
  | "equipment"
  | "receivables"
  | "contracts"
  | "reputation";

export type ProblemSubjectKind =
  | "student"
  | "class"
  | "unit"
  | "asset"
  | "contract"
  | "employee";

export interface ProblemSubject {
  kind: ProblemSubjectKind;
  id: string;
  label: string;
  /** Rota opcional para abrir a ficha/tela do sujeito. */
  href?: string;
}

export interface ProblemImpactItem {
  label: string;
  cents: number;
  /** Ex.: "3 mensalidades", "reparo estimado", "receita da hora vazia". */
  method: string;
}

export interface Problem {
  id: string;
  domain: ProblemDomain;
  /** Código estável do detector. Ex.: "class_underfilled". */
  code: string;
  typeLabel: string;
  subject: ProblemSubject;
  title: string;
  summary: string;
  predictedWindow: { label: string; start: string; end: string; days: number };
  confidence: "low" | "medium" | "high";
  impactCents: number;
  impactBreakdown: ProblemImpactItem[];
  evidence: ProblemEvidence[];
  actions: ProblemAction[];
  status: "open" | "monitoring" | "in_progress" | "resolved" | "dismissed";
  owner?: string;
  dueAt?: string;
  /** Compatibilidade com o modelo atual. Null para sujeitos não-aluno. */
  studentId: string | null;
  student: QueueItem | null;
  signals: string[];
}
```

Regras:

- `impactBreakdown` é obrigatório em problemas novos. O número agregado nunca aparece
  sozinho; a fórmula fica a um clique.
- `confidence` é qualitativa. Não inventar percentual.
- `status` novo: `in_progress`, `resolved`, `dismissed`. Hoje só existe `open | monitoring`.
- `typeLabel` vem de um registro, não de `if` espalhado.
- `signals` deixa de ser `ProblemType[]` e passa a ser `string[]` para acomodar códigos
  de outros domínios.

### Compatibilidade

Manter `ProblemType` para os tipos atuais (`churn`, `payment`, `training`, `compound`) e
adicionar `domain: "retention"` a eles. A UI antiga continua funcionando; a nova passa a
ler `domain` e `code`.

---

## 4. Domínios e módulos

### 4.1 Retenção — core (já existe)

- **Sujeito:** aluno.
- **Pergunta:** quem vai cancelar, quando e por quê?
- **Dados:** `students`, `attendance`, `payments`, `enrollments`, `assessments`,
  `training_plans`, `actions`.
- **Detectores atuais:** evasão, inadimplência, treino vencido, composto.
- **Melhorias obrigatórias nesta fase:**
  - explicar o valor em risco (hoje é 3× a mensalidade no alto e 2× no médio);
  - corrigir o texto "em mensalidades em jogo" quando o número é projetado;
  - data explícita de próximo contato;
  - cobertura de dados no onboarding;
  - deduplicação por aluno mantida.
- **Critério de aceite:** os 43 checks de `npm run qa` continuam passando; a tela explica
  a metodologia do impacto.

### 4.2 Ocupação — Pro v1

- **Sujeito:** turma.
- **Pergunta:** onde estou perdendo receita por hora/aula?
- **Dados:** `classes` (capacidade, dia, horário), `enrollments` ativos, `attendance`
  recente. **Nenhum dado novo.**
- **Detectores:**
  - `class_underfilled`: ocupação < 40% por 3 semanas seguidas.
  - `class_waitlist_mismatch`: fila em uma turma e vaga na mesma faixa de horário.
  - `class_no_show`: no-show > 30% nas últimas 4 semanas.
  - `student_without_class`: aluno ativo sem turma há 14+ dias.
  - `schedule_conflict`: aluno em duas turmas no mesmo horário.
  - `instructor_overload`: professor acima do limite configurado.
- **Impacto:** `(capacidade - matriculados) × mensalidade × 4` por mês, com a fórmula
  visível.
- **Ações:** remanejar alunos, fundir turmas, abrir/fechar horário, campanha de
  preenchimento.
- **Pré-requisitos:** nenhum além do modelo atual.
- **Critério de aceite:** 3 detectores validados no seed; nenhum falso positivo em turma
  cheia; impacto explicado no card; seção no e-mail.

### 4.3 Treino e reavaliação — Pro v2

- **Sujeito:** aluno (visão agregada por professor).
- **Pergunta:** quem está treinando sem acompanhamento e vai perder percepção de valor?
- **Dados:** `assessments`, `training_plans`, `attendance`, `enrollments`.
- **Detectores:**
  - `assessment_overdue`: última avaliação > 120 dias.
  - `plan_stale`: plano sem atualização > 90 dias.
  - `plan_missing`: aluno ativo sem plano.
  - `return_without_assessment`: voltou após 30+ dias sem reavaliação.
  - `high_frequency_no_assessment`: 2+ visitas/semana sem avaliação há 180 dias.
  - `instructor_backlog`: professor com N alunos vencidos.
- **Impacto:** `mensalidade × 3` (proxy de retenção) + estimativa de upsell de personal,
  separada e rotulada.
- **Ações:** agendar reavaliação, atribuir professor, atualizar plano, dar feedback.
- **Guardrail:** guardar apenas datas, status e responsável. Nada de prontuário, lesão,
  bioimpedância ou dado de saúde.
- **Critério de aceite:** visão por professor; ação gera tarefa; nenhum campo de saúde;
  seção no e-mail.

### 4.4 Equipe — Pro v1

- **Sujeito:** funcionário / aluno sem dono.
- **Pergunta:** a fila de problemas está sendo executada por quem?
- **Dados:** `actions`, `created_by`, `outcome`, `returned_at`, risco do aluno.
- **Detectores:**
  - `student_without_owner`: aluno de alto risco sem responsável.
  - `followup_overdue`: contato com 5+ dias sem retorno.
  - `low_contact_volume`: pessoa abaixo da meta semanal.
  - `slow_response`: tempo até o primeiro contato > 48h.
  - `uneven_load`: concentração de alunos em uma pessoa.
- **Impacto:** soma do valor em risco dos alunos sem dono ou atrasados.
- **Ações:** atribuir, escalar, definir meta.
- **Pré-requisito:** autenticação real, papéis e permissões. Hoje `created_by` é fixo no
  demo.
- **Critério de aceite:** dashboard por pessoa; nenhuma gamificação tóxica; permissões
  respeitadas.

### 4.5 Equipamentos — Operação

- **Sujeito:** ativo.
- **Pergunta:** qual equipamento vai quebrar, parar a academia ou custar caro?
- **Dados novos:**
  - `equipment` (nome, categoria, marca, modelo, série, compra, garantia, fornecedor,
    criticidade, valor de reposição, status);
  - `maintenance_plans` (intervalo por dias ou uso, checklist, responsável);
  - `maintenance_events` (preventiva, corretiva, custo, fornecedor, tempo parado);
  - `equipment_incidents` (falha reportada por QR code).
- **Detectores:**
  - `preventive_overdue`: preventiva vencida por data ou uso.
  - `recurring_failure`: 3+ falhas em 90 dias.
  - `asset_down`: parado há mais de 48h.
  - `repair_vs_replace`: reparo > 40% do valor de reposição.
  - `warranty_expiring`: garantia vence em 30 dias.
  - `critical_asset_without_plan`: ativo crítico sem plano.
- **Impacto:** reparo estimado + receita perdida por dia parado + risco de acidente
  (qualitativo). Fórmula visível.
- **Ações:** abrir OS, chamar fornecedor, retirar de uso, agendar preventiva.
- **Diferencial:** ligar a falha ao aluno. Se a esteira parou, mostrar quais alunos usam
  aquele horário e sugerir contenção. Nenhum CMMS genérico faz isso.
- **Pré-requisitos:** cadastro de ativos, QR code, adoção da recepção/professor.
- **Critério de aceite:** fluxo de QR code no celular; importação CSV de ativos; 5 design
  partners; 3 reparos evitados documentados.

### 4.6 Recebíveis — Operação (somente leitura)

- **Sujeito:** aluno / contrato.
- **Pergunta:** qual receita está prestes a não entrar?
- **Dados:** `payments` + campos novos (`card_status`, `renegotiation_status`).
- **Detectores:**
  - `payment_overdue`: 2+ parcelas em aberto.
  - `card_failed`: cartão recusado.
  - `renegotiation_broken`: acordo não cumprido.
  - `annual_expiring`: plano anual vence em 30 dias.
  - `price_not_applied`: reajuste não aplicado.
- **Impacto:** valor em atraso + risco de churn.
- **Ações:** contatar, renegociar, atualizar cartão.
- **Guardrail:** não fazer cobrança, nota fiscal, conciliação ou contabilidade.
- **Critério de aceite:** nenhuma escrita financeira; apenas alerta e registro de ação.

### 4.7 Contratos e fornecedores — Operação

- **Sujeito:** contrato.
- **Pergunta:** qual contrato vai renovar sozinho ou subir de preço sem eu ver?
- **Dados novos:** `contracts` (fornecedor, valor, início, renovação, aviso prévio,
  reajuste, SLA).
- **Detectores:**
  - `auto_renewal_soon`: renovação automática em 30 dias.
  - `price_adjustment`: reajuste acima do combinado.
  - `notice_window`: janela de cancelamento aberta.
  - `sla_breach`: fornecedor abaixo do SLA.
- **Impacto:** valor anual do contrato; economia potencial na renegociação.
- **Ações:** renegociar, cancelar, renovar.
- **Critério de aceite:** importação CSV; lembretes; nenhum pagamento.

### 4.8 Reputação e NPS — opcional

- **Sujeito:** aluno / unidade.
- **Dados:** pesquisa pós-treino, avaliações públicas, reclamações.
- **Detectores:** detrator, avaliação negativa, reclamação recorrente.
- **Impacto:** risco de churn e de reputação.
- **Ações:** recuperar, responder, escalar.
- **Critério de aceite:** link de pesquisa; painel simples; sem scraping frágil no MVP.

---

## 5. Arquitetura

### 5.1 Estrutura de pastas proposta

```
server/src/problems/
  types.ts              # ProblemDomain, candidatos, contexto
  context.ts            # carregamento em lote por org
  registry.ts           # lista de detectores habilitados
  priority.ts           # score, dedupe, diversificação
  detectors/
    retention.ts
    occupancy.ts
    training.ts
    team.ts
    equipment.ts
    receivables.ts
    contracts.ts
```

`server/src/services/problems.ts` continua como fachada:

```ts
export function getProblemCenter(orgId, horizonDays, filters) {
  const ctx = loadProblemContext(orgId);
  const enabled = enabledDetectors(orgId);
  const candidates = enabled.flatMap((d) => d.detect(ctx));
  return buildProblemCenter(orgId, candidates, horizonDays, filters);
}
```

### 5.2 Contrato do detector

```ts
export interface ProblemContext {
  orgId: string;
  reference: string;              // YYYY-MM-DD
  settings: OrgSettings;
  modules: ModuleId[];
  cache: ProblemCache;             // mapas carregados uma vez
}

export interface ProblemDetector {
  id: string;
  domain: ProblemDomain;
  detect(ctx: ProblemContext): ProblemCandidate[];
}
```

`ProblemCandidate` é o problema sem `id`/`status`, ou já com eles. O orquestrador
normaliza, deduplica e ordena.

### 5.3 Contexto em lote

O contexto deve carregar, por organização:

- alunos ativos (id, nome, plano, unidade, entrada);
- agregados de presença (última visita, baseline, recente);
- pagamentos em aberto;
- turmas + matrículas + presença;
- última avaliação por aluno;
- plano de treino por aluno;
- última ação por aluno;
- ativos e contratos, se os módulos estiverem habilitados.

Tudo em mapas. Nada de consulta por aluno dentro do loop. O erro atual de
`recomputeAll` (~10 consultas por aluno) não pode ser repetido no motor de problemas.

### 5.4 Persistência

- **MVP:** calcular sob demanda, como hoje.
- **Estados:** persistir apenas `resolved`, `dismissed`, `in_progress` e ações.
- **Snapshots:** opcional `problem_snapshots` para tendência e relatório mensal.
- **Equipamentos/contratos:** tabelas próprias, com CRUD.
- **Ações:** ver 5.7.

### 5.5 API

```
GET  /api/problems?horizon=7|30|90&domain=...&status=...
GET  /api/problems/:id
POST /api/problems/:id/actions
GET  /api/modules
PUT  /api/settings/modules

GET/POST/PUT  /api/equipment
GET/POST/PUT  /api/contracts
GET           /api/value-report?days=30
```

Regras:

- `domain` é opcional; sem filtro, retorna todos os módulos habilitados.
- O resumo (`ProblemSummary`) ganha `byDomain`.
- `GET /api/problems/:id` devolve evidência e impacto detalhados.
- Ações usam o mesmo contrato de `POST /api/actions`, com `subjectType`/`subjectId`.

### 5.6 UI

- **Uma central:** `/app/problemas` com chips de domínio.
- **Cards:** sujeito, título, janela, confiança, impacto, evidência, ação, dono, prazo.
- **Detalhe:** aba lateral ou página com histórico e ações.
- **Telas de domínio:** ocupação (mapa de calor), equipamentos (registro + QR),
  contratos (lista), treino (visão por professor).
- **Módulos bloqueados:** aparecem com cadeado e “Disponível no Pro”. É upsell, não
  frustração.
- **Relatório de valor:** recuperado, custo evitado, payback.
- **Cobertura de dados:** `% com telefone`, `% com presença`, `% com pagamento`.

### 5.7 Ações genéricas

Hoje `actions` é centrado em aluno. Proposta:

- adicionar `subject_type TEXT NOT NULL DEFAULT 'student'`;
- adicionar `subject_id TEXT`;
- preencher `subject_id = student_id` no backfill;
- manter `student_id` para o fluxo de retenção;
- ampliar `kind`: `contact`, `payment`, `training`, `review`, `maintenance`,
  `schedule`, `renegotiate`, `assign`, `inspect`.

Se a migração ficar arriscada, criar `problem_actions` para os domínios novos e unificar
depois. O importante é não duplicar a lógica de histórico.

### 5.8 Entitlements

```ts
// shared/modules.ts
export type ModuleId =
  | "retention"
  | "occupancy"
  | "training"
  | "team"
  | "equipment"
  | "receivables"
  | "contracts"
  | "reputation";

export const MODULES: Record<ModuleId, {
  name: string;
  plans: PlanId[];
  dependsOn?: ModuleId[];
}> = { ... };
```

- `organizations.plan` já existe; mapear plano → módulos.
- Middleware `requireModule(moduleId)` nas rotas.
- A UI esconde ou bloqueia o que o plano não inclui.
- O e-mail só inclui seções de módulos habilitados.

### 5.9 E-mail

O e-mail de segunda vira **briefing por domínio**:

1. Retenção: 5 alunos.
2. Ocupação: 3 turmas.
3. Treino: 3 reavaliações.
4. Equipe: follow-ups vencidos.
5. Equipamentos: 3 manutenções.

Regras: no máximo 5 itens por seção; link para a central filtrada; se o módulo estiver
desligado, a seção não aparece. O e-mail continua curto.

---

## 6. Dados e onboarding

O maior bloqueio de ativação continua sendo a importação. Antes de abrir módulos novos:

1. **Mapeamento manual de colunas** com salvamento por organização.
2. **Importação de histórico** de presença e pagamentos, não só a última visita.
3. **Preview com diff** (o que será criado, atualizado e ignorado).
4. **Limite de linhas** e processamento fora do request.
5. **Idempotência** por e-mail/telefone e por data.
6. **Score de cobertura** por organização.
7. **Importação de ativos e contratos** em CSV.

Sem isso, o Pro vende uma promessa que o onboarding não entrega.

---

## 7. Empacotamento e preço

| Plano | Módulos | Preço sugerido |
|---|---|---|
| **Essencial** | Retenção | R$ 297/mês |
| **Pro** | Retenção + Ocupação + Treino + Equipe | R$ 597/mês |
| **Operação** | Pro + Equipamentos + Recebíveis + Contratos | R$ 897/mês |
| **Rede** | Operação por unidade + consolidação | R$ 247/unidade + módulos |

- **Add-ons** para testar: Ocupação R$ 79, Treino R$ 99, Equipe R$ 49, Equipamentos
  R$ 149, Recebíveis R$ 99, Contratos R$ 49.
- **Faixas por tamanho** são a alavanca mais barata: até 300 alunos, 301–800, 801–1.500,
  1.500+.
- **Anual** com 2 meses grátis e implantação grátis.
- **Regra:** cada módulo precisa de um relatório de valor. Se não mostrar R$ evitado ou
  recuperado, não sustenta renovação.

---

## 8. Roadmap e gates

### Fase 0 — Fundação (2 a 4 semanas)

- Auth real, papéis e permissões.
- Entitlements e `shared/modules.ts`.
- Import v2 com mapeamento manual.
- Timezone por organização.
- Rate limit, CORS allowlist, reseed protegido.
- CI: typecheck, build, qa, auditoria.
- Corrigir texto e metodologia do valor em risco.
- Refatorar `services/problems.ts` para o registro de detectores, mantendo o
  comportamento atual.

**Gate:** todos os testes verdes; 3 CSVs reais importados; 5 organizações piloto.

### Fase 1 — Pro v1: Ocupação + Equipe (4 a 6 semanas)

- Detectores de ocupação e equipe.
- Filtros por domínio na central.
- Seções no e-mail.
- Ações genéricas.
- Relatório de valor v1.

**Gate:** 5 design partners; 40% de adoção do módulo; 3 tipos de problema validados;
nenhuma consulta por aluno no loop.

### Fase 2 — Pro v2: Treino e reavaliação (4 a 6 semanas)

- Detectores de avaliação, plano e professor.
- Visão por professor.
- Ações de agendamento.
- Guardrail de dados de saúde documentado.

**Gate:** 5 partners; 30% de adoção; impacto em retenção medido em 60 dias.

### Fase 3 — Operação: Equipamentos (6 a 10 semanas)

- Cadastro de ativos, QR code, planos de manutenção, incidentes e custos.
- Ligação entre ativo parado e alunos afetados.
- Relatório de custo evitado.

**Gate:** 5 partners; 40% de adoção; 3 reparos evitados documentados.

### Fase 4 — Operação: Recebíveis + Contratos (4 a 6 semanas)

- Alertas somente leitura.
- Registro de contratos e renovações.
- Relatório de valor consolidado.

**Gate:** 5 partners; nenhuma escrita financeira; valor reportado.

### Fase 5 — Opcional

- NPS/reputação.
- Compliance/segurança.
- Aquisição/aula experimental via parceria.

**Regra de kill:** se um módulo não atingir 40% de adoção em 90 dias entre os design
partners, ele não vira plano. Volta para descoberta ou é descartado.

---

## 9. Métricas

**North Star:** **R$ protegidos por organização por mês** (recuperado + custo evitado).

| Métrica | O que responde |
|---|---|
| Ativação: 1ª importação em 48h | O onboarding trava? |
| Cobertura de dados > 80% | O motor tem o que precisa? |
| Organizações ativas na semana | O ritual entrou na rotina? |
| Problemas vistos e agidos por semana | A fila está sendo executada? |
| Taxa de resolução | O problema fecha? |
| Falsos positivos (descartados) | A precisão é aceitável? |
| Adoção por módulo | O Pro se paga? |
| Payback do plano | O cliente renova? |
| Churn do Farol | O produto se sustenta? |
| NPS | O dono recomendaria? |

Metas iniciais: ativação 70% em 7 dias; 60% das organizações ativas por semana; falsos
positivos abaixo de 20%; payback abaixo de 60 dias.

---

## 10. Riscos

| Risco | Mitigação |
|---|---|
| **Scope creep** | No máximo 2 módulos novos por ano; um por vez; kill criteria. |
| **Dado ruim** | Score de cobertura; onboarding assistido; não prometer o que o dado não sustenta. |
| **Baixa adoção** | Design partners; treinamento de 30 min; e-mail com seção do módulo. |
| **Responsabilidade civil** | Equipamento é alerta, não laudo; treino não guarda saúde; financeiro não é aconselhamento. |
| **Performance** | Contexto em lote; cache por snapshot; job assíncrono para importação. |
| **Diluição da marca** | “Farol = antecipação”; Pro é mais problemas, não outro sistema. |
| **Suporte** | Cobrar implantação nos módulos físicos; parceiros para execução. |
| **Complexidade de venda** | Entrada continua simples: retenção. Módulos entram depois da prova. |

---

## 11. Time mínimo

- **Produto/fundador:** priorização, descoberta, venda.
- **1 full-stack:** motor, API, UI.
- **1 designer part-time:** central, cards, telas de domínio.
- **1 customer success/onboarding:** importação, treinamento, valor.

Com 2 pessoas de produto, a ordem é: Fundação → Ocupação → Treino → Equipamentos.
Não abrir dois módulos ao mesmo tempo.

---

## 12. Próximos 30 dias

1. Escrever ADR do modelo `Problem` generalizado.
2. Criar `shared/modules.ts` e o middleware de entitlement.
3. Refatorar `services/problems.ts` para `problems/registry.ts`, sem mudar o output.
4. Corrigir a metodologia do valor em risco na UI e no e-mail.
5. Implementar o detector de ocupação e a tela de turmas.
6. Adicionar seção de ocupação no e-mail.
7. Recrutar 5 academias design partners.
8. Definir contrato do piloto Pro e preço.
9. Rodar `npm run qa`, `qa:ui` e `qa:flow` em cada entrega.
10. Medir: problemas vistos, ações registradas, valor reportado.

**Definição de pronto do motor:**

- um domínio novo entra sem mexer no shell da UI;
- todo problema tem evidência, impacto, confiança, ação, dono e prazo;
- deduplicação por sujeito;
- módulo bloqueado por entitlement;
- seção no e-mail;
- relatório de valor;
- teste automatizado por detector.

---

## 13. O que não entra

- Contabilidade, folha de pagamento, estoque e energia.
- Envio automático de mensagem ao aluno.
- Prontuário ou dado sensível de saúde.
- CRM completo ou gestão de marketing.
- BI livre com dezenas de gráficos.

O Farol é um antecipador de problemas. Tudo que não fecha esse ciclo fica fora.
