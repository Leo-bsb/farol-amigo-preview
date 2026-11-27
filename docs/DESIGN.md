# Design — Farol Amigo

## Princípio central

O produto não é um painel para explorar. É **uma fila para executar**.
Toda tela responde a uma pergunta de dono de academia:

1. **Hoje** — quem eu ligo agora?
2. **Alunos** — quem é essa pessoa e o que aconteceu com ela?
3. **Mapa** — onde estou perdendo gente?
4. **Recuperação** — o que a minha ligação está rendendo?
5. **Ajustes** — o Farol está calibrado para o meu negócio?

Regra de ouro: **número com consequência**. Nunca "72 alunos em risco"; sempre
"72 alunos · R$ 31.480 em jogo". Se um número não muda uma decisão, ele sai da tela.

## Personalidade visual

Farol à noite: tinta profunda, luz teal, feixe âmbar.
Sóbrio, denso, adulto. Nada de gradiente roxo, ilustração genérica, emoji em título.

| Token | Uso |
|---|---|
| `ink-900` | texto principal, sidebar |
| `ink-500/400` | texto secundário |
| `ink-200` | bordas |
| `ink-50` | fundo da aplicação |
| `brand-600` | ação primária, links, estado ativo |
| `beam-500` | destaque de valor em risco, alerta de oportunidade |
| `danger-500` | risco alto |
| `warn-500` | risco médio |
| `ok-500` | recuperado, saudável |

Semântica de risco é **sagrada**: vermelho = alto, âmbar = médio, verde = ok.
Nunca use vermelho para erro de formulário e risco ao mesmo tempo na mesma tela.

## Tipografia

- Display (`font-display`, Instrument Serif) **apenas** na landing page e em números-herói.
- Corpo: Inter. Títulos 600, tracking levemente negativo (`-0.01em`).
- Números: `tabular-nums` sempre que estiverem em coluna.
- Escala: 11 / 12 / 13 / 14 / 16 / 20 / 24 / 32 / 44.

## Layout do app

```
┌────────────┬──────────────────────────────────────────────┐
│ sidebar    │ topbar 64px: org · unidade · data · busca    │
│ 248px      ├──────────────────────────────────────────────┤
│            │ conteúdo, max-width 1160px, padding 32px     │
│  marca     │                                              │
│  nav       │                                              │
│            │                                              │
│  rodapé    │                                              │
└────────────┴──────────────────────────────────────────────┘
```

- Sidebar escura (`ink-900`), item ativo com fundo `white/8` e barra teal de 2px à esquerda.
- Topbar branca com borda inferior, sticky.
- Conteúdo em `ink-50`.
- Desktop-first: 1280px é o alvo. Em < 1024px a sidebar colapsa em ícones.
- Nunca scroll horizontal na página; tabelas têm scroll interno.

## Componentes

| Componente | Responsabilidade |
|---|---|
| `AppShell` | sidebar + topbar + outlet |
| `RiskBadge` | pílula `Alto/Médio/Baixo` com ponto colorido |
| `ScoreRing` | score 0–100 em anel, cor pela faixa, tamanho 40/64 |
| `StatCard` | rótulo, valor grande, delta ou hint, ícone opcional |
| `QueueRow` | linha da fila: aluno, motivo, valor, script, ações |
| `StudentDrawer` | painel lateral direito 560px, detalhe do aluno |
| `Timeline` | eventos com trilho vertical e tom por tipo |
| `ActionSheet` | registrar desfecho: 4 botões + nota + confirmar |
| `EmptyState` | ícone, título, explicação, ação |
| `Toast` | feedback de 3s, canto inferior direito |
| `SegmentedControl` | filtros Alto/Médio/Todos |
| `AttendanceSpark` | mini gráfico de 12 semanas |
| `PageHeader` | título, subtítulo e ações à direita |

Estados obrigatórios em **toda** tela: `loading` (skeleton com a mesma silhueta do
conteúdo), `empty`, `error` (com botão "Tentar de novo"). Nunca spinner central.

## Telas

### `/` — Landing (pública)

Hero escuro ocupando ~72vh, headline em duas linhas, subtítulo, dois CTAs
("Ver demonstração" → `/entrar`, "Como funciona" → âncora).
À direita do hero: **mock do e-mail de segunda 7h** em cartão branco, com 3 nomes
reais do seed e o selo "R$ 4.310 em jogo". Abaixo: problema (3 colunas com números),
como funciona (3 passos), "o que não é" (3 itens), preço (2 cartões), FAQ (4 itens,
`<details>`), rodapé.

Copy em `docs/BRAND.md` (fornecido). Não invente depoimento de cliente real:
use bloco "resultados dos pilotos" com números marcados como ilustrativos.

### `/entrar` — escolha da demonstração

Fundo tinta, cartão central. Título "Entre na demonstração".
Dois cartões (Academia Movimento / Idiomas Horizonte) com segmento, cidade, nº de
alunos e um selo "dados fictícios". Clique → `POST /auth/demo` → `/app`.
Rodapé: "Ambiente de demonstração. Nenhum dado real é usado."

### `/app` — Hoje

Ordem da página:

1. **Faixa de contexto** (não é card): "Segunda-feira, 23 de novembro · 9 alunos em risco alto" com ponto vermelho pulsando.
2. **4 StatCards**: Em risco alto (valor em R$), Em risco médio, Recuperados 30d (R$), Churn do mês vs. setor.
3. **Fila de ação** — card principal, título "Ligar hoje" + contador. Cada `QueueRow`:
   - ScoreRing 40 · nome · plano e valor
   - Motivo principal em uma linha + "há 23 dias sem aparecer"
   - Valor em risco em âmbar, tabular
   - Botão **"Ver roteiro"** (expande inline com o script) e **"Registrar"**
   - Ações rápidas: `Ligou` `Retornou` `Sem resposta` — 1 clique, sem modal
4. **Coluna direita (360px)**: "Churn — últimos 6 meses" (linha + benchmark tracejado), "Turmas em alerta" (top 4).
5. Estado vazio: "Nenhum aluno em risco alto. Sua fila está limpa." com confete discreto? Não. Só tipografia.

Atalhos: `J/K` navega, `Enter` abre detalhe, `R` registra retorno.

### `/app/alunos` — base completa

Tabela com busca, filtro de faixa, filtro de unidade, paginação.
Colunas: Aluno (nome + e-mail), Plano, Turma, Última visita, Score, Risco, Valor em risco.
Linha clicável abre `StudentDrawer`.

### `StudentDrawer`

Header escuro com nome, plano, score grande, badge.
Abas: **Resumo** (motivos com barras de pontos, gráfico de 12 semanas, roteiro),
**Histórico** (timeline completa), **Financeiro** (parcelas), **Ações** (registros).
Rodapé fixo: "Registrar ação" + "Ligar" (mostra telefone em `tel:`).

### `/app/mapa` — Mapa de evasão

- Linha 1: 4 StatCards (churn, benchmark, ocupação média, vagas ociosas).
- Linha 2: churn 6 meses (área) + churn por modalidade (barras horizontais).
- Linha 3: churn por tempo de casa (barras) + heatmap de ocupação por dia/hora (grade CSS, 7×12, escala teal).
- Linha 4: tabela de turmas com barra de ocupação e risco.

### `/app/recuperacao`

- StatCards: contatados, recuperados, conversão, R$ salvo.
- Gráfico semanal contatados vs. recuperados.
- Conversão por motivo (tabela).
- Últimas ações (lista compacta com desfecho colorido).

### `/app/ajustes`

- Organização (nome, cidade, plano) e unidades.
- **Pesos do score**: 6 sliders/inputs numéricos, soma exibida em destaque,
  aviso quando ≠ 100, botão "Salvar e recalcular" (explica que reprocessa a base).
- Multiplicador combo e thresholds (alto/médio).
- **Importar CSV**: dropzone, preview de 5 linhas com mapeamento detectado,
  avisos, botão "Importar N linhas".
- Histórico de importações.

## Microcopy

- Verbo no imperativo, 2ª pessoa: "Ligar hoje", "Registrar retorno".
- Datas relativas até 30 dias ("há 23 dias"), absolutas depois.
- Moeda: `R$ 1.480` sem centavos quando inteiro; `R$ 149,90` quando houver centavos.
- Nunca "Ops!", "Ups", "Eita". Erro é: "Não foi possível carregar a fila. Tentar de novo".
- Não use "IA", "algoritmo", "machine learning". Use "regras", "sinais", "motivo".

## Acessibilidade

- Contraste mínimo AA.
- Todo botão de ícone tem `aria-label`.
- Foco visível (anel teal de 2px).
- Drawer prende o foco e fecha com `Esc`.
- Cores de risco sempre acompanhadas de texto.
