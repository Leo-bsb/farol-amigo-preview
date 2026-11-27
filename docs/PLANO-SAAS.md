# Plano SaaS — custo, conversão e retenção

Reanálise do Farol Amigo com foco em **custo de operação**, **conversão de novos clientes**,
**uso semanal** e **retorno percebido**. O que não depende de deploy/contrato já foi
executado nesta rodada; o restante está priorizado.

## 1. Diagnóstico curto

O produto já tem o núcleo certo: lê frequência e pagamentos, explica o risco e entrega uma
lista curta com o que falar. As maiores oportunidades não estão em mais gráficos, e sim em:

1. **Fazer o número aparecer antes do login.** O dono precisa ver quanto perde por mês
   antes de aceitar testar.
2. **Fechar o ciclo do contato.** Abrir o WhatsApp e não registrar o envio quebra a medição
   e esconde o retrabalho.
3. **Cobrar o follow-up.** A maior perda está no aluno contatado que não respondeu, não em
   mais um nome novo.
4. **Provar retorno.** "Recuperamos 25 alunos" não paga a assinatura; "cada R$ 1 do plano
   virou R$ 7,10" paga.
5. **Reduzir custo de entrega.** Bundle único de ~862 kB e API sem compressão/cache são
   desperdício de banda em qualquer free tier.

## 2. O que foi executado nesta rodada

| Frente | Entrega | Efeito |
|---|---|---|
| Conversão | Calculadora de exposição na landing (alunos, ticket, churn) | Mostra alunos/receita perdidos e quantos recuperados pagam o plano, sem prometer taxa |
| Conversão | CTA "Ver a fila com meus números" | Leva o visitante para a demonstração com a dor quantificada |
| Uso | Canal `whatsapp` em `actions` + botão "Registrar envio" | Mede o canal que o gestor realmente usa e alimenta histórico/ficha |
| Uso | Aba **Follow-up** na Abordagem (2+ dias sem retorno) | Prioriza retomada em vez de só buscar nomes novos |
| Uso | Badge "Retomar" na fila e nos cards | O caso esquecido volta para a frente |
| Uso | E-mail de segunda com seção "Retomar contato" | O follow-up chega pronto, sem depender de abrir o painel |
| Retenção | Retorno do Farol na Recuperação (`paybackMultiple`, `netValueCents`) | Prova financeira do plano no período |
| Retenção | Conversão por canal (ligação/WhatsApp/e-mail/visita) | Mostra o que funciona e orienta a equipe |
| Retenção | Contagem por **alunos distintos**, não tentativas | Métrica honesta; evita conversão acima de 100% |
| Custo | `compression()` no Express | Menos bytes por resposta JSON/HTML |
| Custo | Cache imutável para assets com hash; `index.html` sem cache | Menos revalidação e egress |
| Custo | Rotas lazy + `manualChunks` | Landing não baixa Recharts (~397 kB); entry inicial ~102 kB |
| Custo | Fila em lote (4 consultas/página) | Já executado antes; mantido e documentado |
| Plataforma | Migração automática do CHECK de `actions` | Bancos antigos ganham `whatsapp` sem perder histórico |
| Plataforma | Node `>=22.5` e `tsx` como dependência de runtime | Produção não quebra com `npm ci --omit=dev` |
| Nicho | Camada `shared/niches.ts` com academia como padrão e escola como segundo pack | Vocabulário, benchmark e copy por nicho sem fork de código |
| Antecipação | `GET /problems` + tela `/app/problemas`: evasão, inadimplência e treino deduplicados por aluno | Sai de “fila de alunos” para “fila de problemas com evidência, janela, impacto e ação” |
| Briefing | E-mail de segunda com bloco “Problemas da semana” | O ritual semanal passa a entregar antecipação, não só a fila |

Evidências: `docs/QA.md` (Rodada 7), `server/data/qa/app-problemas.png`,
`server/data/qa/flow-problemas.png`, `app-recuperacao.png`,
`flow-abordagem-whatsapp.png` e `flow-recuperacao-canal.png`.

## 2.1 Decisão de nicho: academia primeiro

O Farol **não** vira projeto sob medida por empresa. A estratégia é microSaaS vertical
multi-nicho com motor compartilhado:

- **Academia** é o foco comercial e de validação (3–5 pilotos pagos).
- **Escola de idiomas** é o segundo pack, pronto para quando houver tração.
- O que muda: vocabulário, benchmark, avaliação, copy da landing, templates de abordagem,
  preço e mapeamento de importação.
- O que não muda: motor de risco, fila, e-mail, ações, recuperação, schema e operação.

O pack vive em `shared/niches.ts`. O `segment` da organização escolhe o pack. Novo nicho
é configuração + seed, não um novo backend. Customização por cliente só entra como
enterprise add-on (SSO, integração, SLA), sem fork.

## 2.2 O produto é o centro de problemas; o e-mail é o ritual

O e-mail semanal sozinho é canal, não produto. A tela `/app/problemas` passa a ser a sala
de controle:

- **Ver:** o que está acontecendo;
- **Antecipar:** o que vai acontecer em 7/30/90 dias, com evidência e confiança;
- **Agir:** ação sugerida, dono e prazo;
- **Provar:** impacto e resultado.

O motor deduplica por aluno e cruza evasão, inadimplência e treino. O e-mail vira o
briefing executivo de segunda.

## 3. Alavancas de custo (ordem de impacto)

| Alavanca | Situação | Próximo passo |
|---|---|---|
| Egress de assets | Feito: cache imutável + compressão + code-split | Ativar CDN (Cloudflare Pages) na frente do build |
| Banco | SQLite local, zero instância | Postgres/Supabase só quando houver multi-instância ou backup gerenciado |
| E-mail | Resend por envio; modo prévia local | Domínio verificado + bounce/complaint handling |
| Cálculo | Engine puro, fila em lote | Cachear `outreach` por snapshot se a base passar de ~5k alunos |
| Outbox de prévia | Cresce sem retenção | Limpar arquivos com +30 dias no modo demo |
| Observabilidade | Logs de erro apenas | Request ID + latência p95 + alerta de falha de e-mail |
| Testes | Scripts TS + smoke + UI | CI em GitHub Actions; rodar em PR |

## 4. Conversão e prospecção (próximas apostas)

1. **Diagnóstico com captura de lead.** A calculadora vira um formulário curto
   (e-mail + segmento) e envia um PDF/resumo com a faixa de perda e os próximos passos.
   *Impacto alto, esforço médio.* Exige endpoint público, anti-spam e LGPD.
2. **Modo "veja com seus números" no demo.** Query string com alunos/ticket/churn para
   personalizar a landing e o e-mail de exemplo. *Impacto médio, esforço baixo.*
3. **Página de segmento.** Uma landing para academia e outra para escola, com vocabulário,
   benchmark e print do produto no segmento. *Impacto médio, esforço baixo/médio.*
4. **Caso piloto honesto.** Assim que houver 1 piloto, publicar número real com método e
   período. Sem isso, manter "em operação nos primeiros pilotos".
5. **Parceria com consultores/ERPs.** Comissão recorrente ou diagnóstico avulso white-label.
   *Impacto alto, esforço comercial.*
6. **Oferta anual com implantação grátis.** Já está na landing; falta checkout e contrato.

## 5. Uso e satisfação (produto)

1. **Onboarding guiado por cobertura de dados.** Mostrar `% com telefone`, `% com presença
   recente`, `% com pagamento` e o que cada ausência impede no score. *Próximo passo.*
2. **Data do próximo contato.** Hoje o follow-up é derivado (2+ dias). Um campo explícito
   permite "me lembre terça" e alimenta o e-mail. *Médio.*
3. **Meta semanal por unidade/equipe.** Hoje a meta é fixa em 5. Ajustar ao tamanho da base
   e ao plano. *Baixo.*
4. **Importação de histórico de presença e pagamentos.** O CSV atual só grava a última
   visita; `frequency_drop` e `payment` não funcionam para tenants importados. É o maior
   bloqueio de ativação real. *Alto impacto, esforço alto.*
5. **Registro de resultado por canal com custo.** "WhatsApp custa 0, ligação custa 8 min"
   para orientar a equipe. *Médio.*
6. **Modo equipe.** Quem contatou, quantos por pessoa, ranking sem gamificação tóxica.
   *Médio; hoje `created_by` é fixo no demo.*

## 6. Retorno financeiro e retenção do cliente Farol

1. **Preço real no banco.** Hoje `monthlyFeeCents` vem da tabela pública; contratos com
   desconto, anual e rede precisam de coluna própria. *Bloqueia relatório financeiro exato.*
2. **Cobrança e dunning.** Stripe/Asaas + status de assinatura + bloqueio suave. *P0 de SaaS.*
3. **Relatório mensal de valor.** Fechamento do mês com recuperados, valor salvo, payback e
   alunos que precisam de atenção. *Alto valor de renovação.*
4. **Metas e alertas de queda de uso.** Se o gestor não registra contato por 2 semanas, o
   risco é do Farol também. *Médio.*
5. **Plano Rede com consolidação real por unidade.** Hoje a base é multi-unidade, mas a
   visão executiva da rede ainda é limitada. *Médio.*

## 7. Bloqueios de plataforma (antes de vender de verdade)

| Bloqueio | Risco | Correção |
|---|---|---|
| Auth demo `Bearer demo:<orgId>` | Qualquer um forja tenant | Supabase Auth + JWT + RLS/escopo por org |
| `/admin/reseed` | Apaga a base se `NODE_ENV` faltar | Exigir `ALLOW_RESEED=1` + token em produção |
| Sem billing | Não há receita recorrente | Stripe/Asaas + webhook + estado da assinatura |
| SQLite single-node | Sem HA/backup gerenciado | Postgres + migrações versionadas |
| LGPD | Sem política, retenção e exclusão | Páginas, DPA, export/delete por aluno |
| Sem CI | Regressão silenciosa | GitHub Actions: typecheck, build, qa, qa:outreach |
| Sem observabilidade | Falha descoberta pelo cliente | Logs estruturados, request ID, alerta de e-mail |
| Rate limit | Abuso de auth/import | Limite por IP/org e tamanho de CSV |
| CORS aberto | Chamadas de qualquer origem | `CORS_ORIGIN` por ambiente |

## 8. Roadmap 30 / 60 / 90

### 30 dias — vender melhor o que já existe
- [x] Calculadora de exposição na landing
- [x] Follow-up na UI e no e-mail
- [x] WhatsApp como canal registrável
- [x] Retorno do plano + conversão por canal
- [x] Compressão, cache e code-split
- [x] Camada de nicho com academia padrão
- [x] Centro de problemas com evasão, inadimplência e treino
- [ ] Onboarding de cobertura de dados
- [ ] Preço real por contrato no banco
- [ ] CI mínimo (typecheck + build + qa + qa:outreach)

### 60 dias — ativar e reter de verdade
- [ ] Importação de presença (histórico) e pagamentos
- [ ] Data explícita de próximo contato
- [ ] Relatório mensal de valor
- [ ] Auth real + isolamento por org
- [ ] Billing + dunning
- [ ] Rate limit e hardening de admin

### 90 dias — escala com custo controlado
- [ ] Postgres + migrações + backup
- [ ] Observabilidade e alertas
- [ ] CDN + imagens otimizadas
- [ ] Páginas LGPD e export/delete
- [ ] Teste de carga com 10k alunos/org
- [ ] Caso piloto com número real

## 9. Métricas que passam a importar

| Métrica | O que responde |
|---|---|
| Ativação: 1ª importação em 48h | O onboarding trava? |
| Gestor ativo semanal (abriu ou recebeu e-mail) | O produto entrou na rotina? |
| Contatos por aluno em risco | A fila está sendo executada? |
| Follow-up vencido por semana | O retrabalho está sendo esquecido? |
| Conversão por canal | O que a equipe deve priorizar? |
| Payback do plano | O cliente renova? |
| Churn do próprio Farol | O produto se paga para o cliente? |
| CAC por canal | O growth está saudável? |

## 10. Regra de produto que não muda

O Farol **não envia mensagem ao aluno**. Ele prepara o link, a mensagem e o contexto; quem
fala é o gestor. Toda evolução de WhatsApp deve preservar esse limite — é o que reduz risco
de spam, banimento e LGPD, e é parte da promessa da marca.
