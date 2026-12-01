# API — Farol Amigo

Base: `http://localhost:3333/api`
Todos os tipos de payload estão em [`shared/contracts.ts`](../shared/contracts.ts). **Não invente campos.**

## Autenticação (demonstração)

Não há login real. O cliente escolhe uma organização de demonstração e recebe um token opaco.

| Método | Rota | Corpo | Resposta |
|---|---|---|---|
| `GET` | `/auth/orgs` | — | `OrgSummary[]` |
| `POST` | `/auth/demo` | `{ orgId: string }` | `SessionResponse` |

Todas as rotas abaixo exigem o header:

```
Authorization: Bearer demo:<orgId>
```

Sem header ou com org desconhecida → `401 { error: "unauthorized", message }`.

## Nichos

`Segment` e `NicheId` hoje têm os mesmos valores: `academia` e `escola`. O pack de nicho
define `segmentLabel`, benchmark de churn, vocabulário, rótulo de avaliação, preço e copy
da landing. A organização escolhe o pack pelo campo `segment`; cada `QueueItem` expõe
`niche`.

Academia é o pack padrão comercial. Escola usa o mesmo motor e o mesmo schema, mudando
apenas a camada de apresentação/linguagem. Adicionar um nicho novo deve ser configuração
em `shared/niches.ts`, não um fork de código.

## Painel

| Método | Rota | Resposta |
|---|---|---|
| `GET` | `/dashboard` | `DashboardResponse` |

`dashboard.queue` = até 8 itens de maior exposição (`score × valueAtRiskCents`) entre os `high` e `mid`,
com no máximo 2 casos por motivo dominante (a fila mistura motivos de propósito).
`dashboard.lastImport` = última linha de `imports` ou `null`.

## Fila e alunos

| Método | Rota | Query | Resposta |
|---|---|---|---|
| `GET` | `/risk/queue` | `band?`, `search?`, `limit?` (padrão 50) | `{ items: QueueItem[], total: number }` |
| `GET` | `/students` | `search?`, `band?`, `unitId?`, `page?` (1), `pageSize?` (25) | `{ items: QueueItem[], total, page, pageSize }` |
| `GET` | `/students/:id` | — | `StudentDetail` |

`band` aceita `high`, `mid`, `low`. `search` casa com nome, e-mail ou telefone (case-insensitive).

Cada `QueueItem` carrega também:

| Campo | Conteúdo |
|---|---|
| `niche` | `academia` ou `escola`: pack de vocabulário/benchmark da organização. |
| `phone` | Telefone como está no cadastro. |
| `classSchedule` | Dia e hora da turma principal (`"Terça, 19:00"`) ou `null`. |
| `outreach` | Plano de contenção pronto (ver abaixo). |

## Abordagem (contenção de churn)

| Método | Rota | Query | Resposta |
|---|---|---|---|
| `GET` | `/outreach/plan` | `band?`, `limit?` (24) | `OutreachPlanResponse` |

Sem `band`, a rota usa os alunos de risco **alto e médio**, ordenados por exposição
(`score × valueAtRiskCents`). `limit` controla quantas fichas completas voltam (1–100);
o resumo da campanha é calculado sobre a fila inteira (até 500 itens), não só sobre a página.

Cada `item.outreach` contém:

| Campo | Conteúdo |
|---|---|
| `channel` | `whatsapp` quando há telefone válido; senão `ligacao`. |
| `strategy` | Nome curto da estratégia, ex.: `"Contenção combinada"`. |
| `angle` | Por que este aluno e por que agora. |
| `offer` | Oferta operacional (reencaixe, acordo, reavaliação). Sem desconto inventado. |
| `nextStep` | Próximo passo concreto depois do contato. |
| `bestTime` | Melhor janela para falar, derivada da turma. |
| `objections` | 3–5 pares `{ objection, response }`. |
| `whatsappMessage` | Mensagem pronta, em nome do gestor. |
| `whatsappUrl` | `https://wa.me/<E164>?text=<mensagem codificada>` ou `null`. |
| `callScript` | Roteiro falado (reaproveita o script de risco). |
| `followUp` | Passos D+2, D+5 e D+7. |
| `tone` | `urgent`, `warm`, `practical` ou `direct`. |

**O Farol Amigo não envia mensagem ao aluno.** O link `wa.me` apenas abre o WhatsApp do
gestor com o texto preenchido; ele revisa e aperta enviar. O telefone é normalizado para
o formato internacional brasileiro (`55` + DDD + número) e números implausíveis (0800,
DDD inválido, quantidade errada de dígitos) devolvem `whatsappUrl: null`.

## Centro de problemas (antecipação)

| Método | Rota | Query | Resposta |
|---|---|---|---|
| `GET` | `/problems` | `horizon?` (7), `domain?` | `ProblemCenterResponse` |
| `GET` | `/modules` | — | `ModuleSummary[]` |
| `POST` | `/problems/:id/state` | — | `Problem` |

`domain` aceita `retention`, `occupancy`, `training`, `team`, `equipment`, `receivables`,
`contracts` ou `reputation`. Sem filtro, retorna todos os módulos habilitados. O resumo
(`summary.byDomain`) é sempre global; o filtro recorta apenas a lista.

O motor cruza domínios e devolve **um problema por sujeito + domínio**:

- `retention`: evasão, inadimplência e treino vencido; um aluno com 2+ sinais vira
  `compound`.
- `occupancy`: turma abaixo de 40%, no-show, fila no horário errado, aluno sem turma,
  conflito de grade e professor sobrecarregado.
- `training`: plano ausente/vencido, revisão próxima, aderência baixa e reavaliação
  ausente/vencida.
- `team`: aluno de alto risco sem dono, follow-up vencido, volume baixo e carga desigual.
- `equipment`: preventiva vencida, falha recorrente, ativo parado, reparo vs troca,
  garantia e incidente aberto.
- `receivables`: atraso, cartão recusado/vencendo, acordo quebrado, anual vencendo,
  reajuste não aplicado e chargeback.
- `contracts`: renovação automática, aviso prévio, reajuste, contrato vencido e categoria
  duplicada.

Cada `Problem` contém:

| Campo | Conteúdo |
|---|---|
| `domain` / `code` | Domínio e código estável do detector (ex.: `preventive_overdue`). |
| `type` / `typeLabel` | Categoria de UI: `churn`, `payment`, `training`, `compound`, `occupancy`, `equipment`, `contracts`, `team`. |
| `subject` | `student`, `class`, `unit`, `asset`, `contract` ou `employee`, com `id`, `label` e `href` opcional. |
| `title` / `summary` | O problema em linguagem de gestor. |
| `predictedWindow` | Janela prevista (`label`, `start`, `end`, `days`). |
| `confidence` | `low`, `medium` ou `high`. |
| `impactCents` | Impacto estimado, sempre acompanhado de `impactBreakdown`. |
| `impactBreakdown` | Parcelas do impacto com `label`, `cents` e `method` (ex.: “3 mensalidades”, “4 semanas de vaga”). |
| `evidence` | Sinais que sustentam a previsão, com `source` opcional. |
| `actions` | O que fazer, com dono, prazo e `kind`. |
| `status` | `open`, `monitoring`, `in_progress`, `resolved` ou `dismissed`. |
| `owner` / `dueAt` | Responsável e prazo quando houver. |
| `student` | `QueueItem` quando o aluno está na fila; `null` para casos operacionais fora dela. |

`POST /problems/:id/state` recebe `{ status, owner?, note? }` e persiste em
`problem_states`. `GET /modules` devolve os módulos com `enabled`, `planLabel` e
`lockedReason` conforme o plano da organização.

O e-mail de segunda incorpora um bloco **Problemas da semana** com os principais casos,
priorizando retenção. Treino e reavaliação guardam apenas datas, status e responsável; o
Farol não prescreve treino nem armazena dado de saúde.

## Pro v2 — treino e reavaliação

| Método | Rota | Query/Corpo | Resposta |
|---|---|---|---|
| `GET` | `/training/overview` | `status?`, `instructor?` | `TrainingOverviewResponse` |
| `PUT` | `/training/plans/:studentId` | `UpsertTrainingPlanRequest` | `TrainingStudent` |
| `PUT` | `/training/:studentId/plan` | alias do anterior | `TrainingStudent` |
| `POST` | `/training/assessments` | `CreateAssessmentRequest` | `CreateAssessmentResponse` |

`status`: `all`, `missing`, `stale`, `assessment_overdue`, `assessment_due`,
`adherence_low`. O módulo exige plano com `training` habilitado; no Essencial retorna
`403 module_locked`.

## Financeiro — recebíveis e contratos

| Método | Rota | Query/Corpo | Resposta |
|---|---|---|---|
| `GET` | `/finance/overview` | `status?` | `FinanceOverviewResponse` |
| `GET` | `/finance/contracts` | — | `SupplierContractItem[]` |
| `POST` | `/finance/contracts` | `UpsertSupplierContractRequest` | `SupplierContractItem` |
| `PUT` | `/finance/contracts/:id` | parcial | `SupplierContractItem` |
| `DELETE` | `/finance/contracts/:id` | — | `{ ok: true }` |
| `POST` | `/finance/renegotiations` | `CreateRenegotiationRequest` | `RenegotiationRecord` |

`status`: `all`, `overdue`, `due_soon`, `card_failed`. O financeiro é somente leitura:
não altera `payments`, não gera boleto e não cobra. Acordos ficam registrados em
`renegotiations`.

## Cobrança do Farol — Asaas

| Método | Rota | Corpo | Resposta |
|---|---|---|---|
| `GET` | `/billing/status` | — | `BillingStatusResponse` |
| `POST` | `/billing/checkout` | `CreateCheckoutRequest` | `CreateCheckoutResponse` |
| `GET` | `/billing/events` | — | `BillingEvent[]` |
| `POST` | `/webhooks/asaas` | payload Asaas | `{ ok, duplicate? }` |

Sem `ASAAS_API_KEY`, o checkout é mock e nenhuma chamada externa acontece. O webhook é
público, valida `asaas-access-token` quando configurado e é idempotente por `external_id`
em `billing_events`.

## Ações

| Método | Rota | Corpo | Resposta |
|---|---|---|---|
| `POST` | `/actions` | `CreateActionRequest` | `CreateActionResponse` |
| `GET` | `/actions` | `days?` (30) | `ActionRecord[]` |

Regras:

- `kind` aceita `call`, `whatsapp`, `email` e `visit`. O WhatsApp é registrado manualmente
  após o gestor enviar a mensagem; o produto não dispara nada.
- `outcome: "returned"` marca o aluno como recuperado e grava `returned_at` na ação.
- `outcome: "refused"` **não** cancela o aluno; apenas registra a recusa.
- Toda ação recalcula `lastAction` do aluno na fila.

## Análises

| Método | Rota | Query | Resposta |
|---|---|---|---|
| `GET` | `/analytics/map` | — | `MapResponse` |
| `GET` | `/analytics/recovery` | `days?` (30) | `RecoveryResponse` |

Em `RecoveryResponse`, `contacted` e `returned` contam **alunos distintos**, não
tentativas: três ligações para a mesma pessoa contam uma. `byKind` compara a conversão
por canal (`call`, `whatsapp`, `email`, `visit`).

O retorno financeiro usa o preço público do plano Farol em `org.monthlyFeeCents`
(`Rede` = R$ 247 × unidades; `Essencial` = R$ 297; demonstração = 0):

| Campo | Cálculo |
|---|---|
| `planCostCents` | `monthlyFeeCents × days / 30` |
| `paybackMultiple` | `recoveredValueCents / planCostCents` (1 casa) |
| `netValueCents` | `recoveredValueCents − planCostCents` |

É uma métrica conservadora: compara o valor **mensal** recuperado com o custo do plano no
mesmo período. Não projeta recorrência futura.

## E-mail de segunda

O produto é o e-mail. Estes endpoints controlam e inspecionam o disparo semanal.

| Método | Rota | Corpo | Resposta |
|---|---|---|---|
| `GET` | `/emails/settings` | — | `EmailSettingsResponse` |
| `PUT` | `/emails/settings` | `UpdateEmailSettingsRequest` | `EmailSettingsResponse` |
| `GET` | `/emails/preview` | — | `EmailPreviewResponse` |
| `POST` | `/emails/send` | `{ dryRun?: boolean }` | `SendEmailResponse` |
| `GET` | `/emails/log` | `limit?` (20) | `EmailLogEntry[]` |

Regras:

- Padrão: `weekday: 1` (segunda), `hour: 7`, `timezone: "America/Sao_Paulo"`, `enabled: true`.
- `recipients` aceita de 1 a 10 e-mails válidos; duplicados são removidos; vazio → `422`.
- `provider`: `"resend"` quando `RESEND_API_KEY` está definida, `"preview"` caso contrário.
- Em modo `preview`, o HTML e o texto são gravados em `server/data/outbox/` e o log recebe
  `status: "preview"`. Nada é enviado pela rede.
- `POST /emails/send` sem `dryRun` envia de verdade (ou grava em disco no modo preview).
  `dryRun: true` devolve o preview sem gravar log.
- O agendador roda a cada 60 s e dispara uma vez por dia, no horário configurado no fuso
  configurado. `lastSentAt` do mesmo dia impede duplicidade. `SCHEDULER=off` desliga.
- O e-mail usa os 5 primeiros itens da mesma fila diversificada do dashboard.
- Cada bloco traz a estratégia de abordagem e, quando o telefone é válido, um botão
  `wa.me` com a mensagem pronta. O envio continua manual dentro do WhatsApp.

## Configurações

| Método | Rota | Corpo | Resposta |
|---|---|---|---|
| `GET` | `/settings` | — | `SettingsResponse` |
| `PUT` | `/settings/weights` | `UpdateWeightsRequest` | `SettingsResponse` |

Validação: a soma dos 6 pesos deve ser **exatamente 100**; `comboMultiplier` entre `1` e `1.5`; `thresholds.high > thresholds.mid`, ambos entre 0 e 100. Caso contrário → `422`.

Ao salvar pesos, recalcular os scores de todos os alunos ativos da organização imediatamente.

## Importação CSV

| Método | Rota | Corpo | Resposta |
|---|---|---|---|
| `POST` | `/import/preview` | `ImportPreviewRequest` | `ImportPreviewResponse` |
| `POST` | `/import/commit` | `ImportPreviewRequest` | `ImportCommitResponse` |

O CSV é enviado como **texto** no JSON (o navegador lê o arquivo com `FileReader`).
Separador `,` ou `;` com detecção automática. Cabeçalho obrigatório. Aceita BOM.

Mapeamento heurístico de colunas (case/acento-insensível):

| Campo | Aliases aceitos |
|---|---|
| `name` | nome, aluno, cliente, name |
| `email` | email, e-mail, mail |
| `phone` | telefone, celular, fone, whatsapp, phone |
| `planName` | plano, modalidade, turma, plano_nome |
| `planValue` | valor, mensalidade, preco, ticket |
| `joinedAt` | entrada, matricula, desde, inicio |
| `lastVisitAt` | ultimo_acesso, ultima_visita, ultima_presenca |

Datas aceitas: `DD/MM/AAAA`, `AAAA-MM-DD`, `DD-MM-AAAA`.
Valores aceitos: `149`, `149,90`, `R$ 149,90`, `1.149,90`.

Commit: upsert por `email` dentro da organização. Linha sem nome ou sem e-mail → `skipped` com warning.

## Administração (apenas `NODE_ENV !== "production"`)

| Método | Rota | Efeito |
|---|---|---|
| `POST` | `/admin/reseed` | Regenera o banco de demonstração |

## Erros

```json
{ "error": "not_found", "message": "Aluno não encontrado", "details": null }
```

| Status | Quando |
|---|---|
| 400 | corpo inválido |
| 401 | token ausente/inválido |
| 404 | recurso inexistente |
| 422 | regra de negócio violada |

## Serve estático

Em produção (`web/dist` existente), o servidor Express serve o build do Vite e devolve `index.html` para qualquer rota não-`/api`. Em desenvolvimento, use o Vite em `5173` com proxy para `3333`.
