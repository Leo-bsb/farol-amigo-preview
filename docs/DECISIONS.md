# Decisões

Registro curto de decisões que mudam comportamento. Formato: data · decisão · por quê · consequência.

---

**2026-11-26 · SQLite local em vez de Supabase no MVP**
A demonstração precisa rodar com um comando, sem Docker, sem conta e sem rede.
O schema usa apenas tipos portáveis e todas as consultas são SQL padrão.
*Consequência:* trocar para Postgres exige mexer em `server/src/db/client.ts` e nos
placeholders (`?` → `$1`). Nenhuma regra de negócio muda.

**2026-11-26 · Autenticação é seleção de organização**
Não há login real: `POST /auth/demo` devolve `Bearer demo:<orgId>`.
*Por quê:* o objetivo é demonstrar o produto, não construir IAM.
*Consequência:* o middleware valida o `orgId` contra a tabela `organizations`;
qualquer evolução para Supabase Auth substitui só esse middleware.

**2026-11-26 · Score é regra, não modelo**
Seis sinais com pesos explícitos e um multiplicador de combo. Nada de ML.
*Por quê:* o dono precisa entender por que a Marina está na lista. Caixa-preta não vende.
*Consequência:* o motor é determinístico, testável e recalcula em < 150 ms para 1.300 alunos.
ML só entra com 50k+ desfechos rotulados — provavelmente nunca.

**2026-11-26 · O produto nunca envia mensagem ao aluno final**
Só o gestor recebe e-mail/lista. A conversa com o aluno é humana.
*Por quê:* evita custo de API, bloqueio, denúncia de spam e a maior parte do risco de LGPD.
*Consequência:* não há fila de disparo, nem template de marketing, nem opt-out a gerenciar.

**2026-11-26 · E-mail de segunda é o produto, o painel é suporte**
A tela "Hoje" replica o e-mail. Se o dono só abrir o e-mail, o produto já funcionou.
*Consequência:* a fila é a primeira tela e precisa caber em 5 nomes acionáveis, não em 50.

**2026-11-26 · Abordagem é uma camada sobre a fila, não um CRM**
Cada aluno de risco ganha estratégia, oferta, objeções e mensagem pronta; a campanha
agrega motivos e uma sequência de cinco passos para a semana.
*Por quê:* a fila responde "quem ligar"; o gestor ainda precisa decidir "o que dizer".
*Consequência:* o plano é derivado do motivo dominante e do contexto da turma. Não há
tabela nova, pipeline de vendas nem histórico paralelo. O ciclo continua registrado em
`actions`.

**2026-11-26 · WhatsApp é link manual, nunca disparo automático**
Geramos `https://wa.me/<E164>?text=<mensagem>` e o gestor abre, revisa e envia.
*Por quê:* mantém a decisão "o produto nunca envia mensagem ao aluno final" e evita API
não oficial, banimento, spam e parte do risco de LGPD.
*Consequência:* não há template aprovado, opt-out ou fila de disparo. A ação continua
sendo registrada manualmente como `call`, sem novo `ActionKind` nem migração de CHECK.

**2026-11-26 · Contexto da fila é carregado em lote**
`loadQueueContext` faz quatro consultas por página em vez de 4–5 por aluno.
*Por quê:* o dashboard carregava 40 candidatos para exibir 8 e chegava a ~180 consultas.
*Consequência:* o custo da fila passa a acompanhar o tamanho da página, não o número de
candidatos. `getQueueItem` usa o mesmo caminho para manter o comportamento idêntico.

**2026-11-26 · WhatsApp é um canal registrável, não um disparo**
`actions.kind` aceita `whatsapp`; o gestor abre o `wa.me`, envia do próprio número e
registra o contato no card ou na ficha.
*Por quê:* sem isso, o canal principal de contenção não entra na conversão por canal e a
equipe perde o histórico do que foi enviado.
*Consequência:* `migrateActionKinds()` reconstrói a tabela `actions` uma vez em bancos
antigos. O produto continua sem API de WhatsApp e sem envio automático.

**2026-11-26 · Follow-up é derivado, não uma tabela nova**
Contato com desfecho diferente de `returned`/`refused` e 2+ dias vira follow-up.
*Por quê:* a maior perda está no contato que ficou sem retorno, não em mais um nome novo.
*Consequência:* a aba Follow-up busca até 100 casos e prioriza quem já foi tocado. Não há
campo de data de próximo contato nem job de lembrete nesta versão.

**2026-11-26 · Retorno do plano na tela de Recuperação**
`OrgSummary.monthlyFeeCents` usa a tabela pública (Essencial 297; Rede 247/unidade) e a
Recuperação mostra `paybackMultiple` e `netValueCents`.
*Por quê:* o cliente precisa ver que o Farol se paga, não só que "recuperou alunos".
*Consequência:* a comparação é conservadora e proporcional ao período. Quando houver
contratos reais, o preço deve vir do banco, não da tabela pública.

**2026-11-26 · Landing ganha calculadora de exposição**
Três sliders (alunos, ticket, churn) mostram alunos/receita perdidos por mês e quantos
alunos recuperados pagam o plano.
*Por quê:* transforma a dor em número antes do login, sem inventar taxa de recuperação.
*Consequência:* a calculadora é 100% client-side e usa o preço público do Essencial. Não
captura lead nem grava nada; o CTA leva à demonstração.

**2026-11-26 · Custo de entrega: compressão, cache e rotas lazy**
`compression()` + cache imutável para assets com hash + `React.lazy`/`manualChunks`.
*Por quê:* reduzir egress e tirar ~397 kB de gráficos do primeiro carregamento da landing.
*Consequência:* a landing cai para ~102 kB de entry + React; telas com gráfico baixam o
chunk de charts sob demanda. O build deixa de ser um único arquivo de ~862 kB.

**2026-11-27 · O produto é o centro de problemas; o e-mail é o ritual**
A tela `/app/problemas` passa a ser a sala de controle: problema, evidência, janela,
impacto, confiança e ação. O e-mail semanal vira o briefing executivo.
*Por quê:* e-mail sozinho é canal, não produto; o cliente paga por antecipação e decisão.
*Consequência:* o núcleo mantém `QueueItem`/`outreach` para a operação de aluno, e uma
camada `Problem` cruza evasão, inadimplência e treino sem duplicar alertas por aluno.

**2026-11-27 · Treino entra como sinal, não como prescrição**
`training_plans` guarda só `updated_at`, `status` e `instructor`.
*Por quê:* treino vencido é um dos sinais mais fortes de desengajamento, mas construir um
app de treino seria outro produto.
*Consequência:* o Farol aponta “quem precisa de revisão” e deixa a prescrição para o
professor/sistema atual. Importação/CSV entra em uma fase posterior.

**2026-11-27 · Deduplicação por aluno e diversificação por tipo**
Cada aluno aparece uma vez; sinais múltiplos viram `compound`. A lista reserva espaço para
inadimplência e treino.
*Por quê:* alerta duplicado gera fadiga e esconde problemas operacionais atrás da evasão.
*Consequência:* o resumo e a fila ficam curtos (até 24 problemas), com evidências
combinadas e ações de donos diferentes.

**2026-11-26 · Academia primeiro; um motor, packs de nicho**
O produto começa pelo nicho de academia, com escola de idiomas como segundo pack usando o
mesmo backend, schema e motor de risco.
*Por quê:* foco comercial sem transformar o Farol em software house ou fork por cliente.
*Consequência:* `shared/niches.ts` concentra vocabulário, benchmark, avaliação, preço e
copy. `segment` escolhe o pack; `QueueItem.niche` leva a escolha para a UI. Novo nicho é
configuração + seed, não um novo produto.

**2026-11-26 · Dados fictícios reprodutíveis**
`SEED=20261126` no gerador. Mesmo banco em qualquer máquina.
*Consequência:* screenshots, QA e demonstração comercial mostram sempre os mesmos números.

**2026-11-26 · Sem depoimento falso na landing**
Bloco de resultados só entra com número real de piloto. Até lá, texto de "em operação
nos primeiros pilotos" com faixa qualitativa.
*Consequência:* menos prova social agora, zero risco de mentira verificável.
