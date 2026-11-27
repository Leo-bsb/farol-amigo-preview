# Handoff — interface Farol Amigo (`web/`)

Interface completa do Farol Amigo, construída sobre os tokens de `web/src/styles.css`.
Escopo deste trabalho: apenas `web/**` (nenhuma alteração em `server/`, `shared/`,
`package.json` ou `docs/`). Dependências existentes foram mantidas.

## Como rodar

```bash
npm run dev          # API :3333 + Vite :5173
npm run build        # build do front em web/dist
npx tsc -p web/tsconfig.json --noEmit
```

## Rotas

| Rota | Tela | Acesso |
|---|---|---|
| `/` | Landing pública | aberta |
| `/entrar` | Escolha da demonstração | aberta; mostra link “Entrar como &lt;org&gt;” se já houver sessão |
| `/app` | Hoje | protegida |
| `/app/alunos` | Base completa | protegida |
| `/app/mapa` | Mapa de evasão | protegida |
| `/app/recuperacao` | Recuperação | protegida |
| `/app/ajustes` | Ajustes | protegida |
| `/app?aluno=<id>` / `/app/alunos?aluno=<id>` | Ficha do aluno (deep link) | protegida |
| `*` | redireciona para `/` | — |

Sem sessão em `/app/*`, o `App` redireciona para `/entrar`. Toda resposta 401 limpa a
sessão, emite `farol:unauthorized`, mostra toast e devolve o usuário para `/entrar`.

## Mapa de arquivos

### Base
| Arquivo | Papel |
|---|---|
| `src/main.tsx` | React root, `BrowserRouter`, `ToastProvider`, CSS |
| `src/App.tsx` | rotas, guard de sessão, listener de 401, sign out |
| `src/lib/api.ts` | cliente `fetch` tipado (`@shared/contracts`), query strings, erros e 401 |
| `src/lib/session.ts` | sessão demo em `localStorage`, token e evento de 401 |
| `src/lib/format.ts` | BRL, percentual, números, datas relativas/absolutas, telefone, rótulos de risco/desfecho |
| `src/lib/hooks.ts` | `useAsync` (mantém dado anterior no refresh), `useDebounce`, `useToast`, `usePageTitle` |
| `src/lib/cn.ts` | `clsx` + `tailwind-merge` |
| `src/styles.css` | tokens da identidade v2 (breu, maré, sinal, papel, Fraunces/Manrope/JetBrains Mono) + utilitários `.card`, `.btn-*`, `.field`, `.textarea`, `.table-farol`, `.nav-link`, `.rule`, `.coord`, `.chart-grid`, animações |

### Componentes
| Componente | Responsabilidade |
|---|---|
| `AppShell` | sidebar `ink-900` 248px com marca `tone="bone"`, seções em mono 9px, traço âmbar no item ativo; topbar de papel com org em Manrope 14px, metadados mono, busca (`/`) e nav mobile repintada |
| `Brand` | símbolo (torre + lanterna + feixes) e wordmark claro/escuro — **não alterar** |
| `PageHeader` | eyebrow mono opcional, título Fraunces 30px, subtítulo Manrope 13px e ações |
| `StatCard` | rótulo mono 9.5px caixa alta, valor Fraunces 34px tabular, delta em chip, rodapé com hairline |
| `RiskBadge` | retângulo mono 9.5px caixa alta, fundo tonal, borda 1px e quadrado de 5px (alto = danger, médio = warn, baixo = ok) |
| `ScoreRing` | anel 32/40/64 com traço fino (1,5–3px), cor pela faixa e número em Fraunces |
| `SegmentedControl` | filtros em trilho `ink-100`, item ativo em papel, rótulos mono |
| `QueueRow` | número `01`–`05` em mono, nome 15px semibold, motivo 12.5px, roteiro em itálico Fraunces sobre papel, valor em âmbar tabular e ações discretas |
| `ActionSheet` | modal de desfecho via portal, opções em blocos de papel e confirmação |
| `StudentDrawer` | ficha 560px, header `ink-900` com nome Fraunces 24px e score grande à direita, abas com sublinhado âmbar, roteiro em papel |
| `Timeline` | histórico com trilho hairline, ícones tonais e data em mono |
| `AttendanceSpark` | 12 semanas em barras `brand-600`, semanas abaixo da média em `ink-200` |
| `ChurnChart` | Recharts linha/área `brand-600` 2px, benchmark tracejado `ink-300`, eixos mono 10px, grid horizontal `ink-100` |
| `ChartTooltip` | tooltip em papel com borda hairline e valores mono |
| `EmailSettingsSection` | seção de Ajustes: status, destinatários, agenda, prévia em iframe e histórico de envios |
| `EmptyState` | ícone em quadro de papel, título Fraunces e texto de apoio |
| `Skeleton` / `SkeletonText` | silhuetas de loading (shimmer do CSS base) |
| `Toast` | provider + feedback 3,8s no canto inferior direito, papel com traço tonal à esquerda |

### Páginas
| Arquivo | Conteúdo |
|---|---|
| `pages/Landing.tsx` | copy aprovada de `BRAND.md` em hero escuro com carta náutica, farol e cartão do e-mail; problema numerado, como funciona, “o que não é”, preço, garantia, FAQ, CTA e rodapé |
| `pages/SignIn.tsx` | escolha da demonstração em fundo breu com farol, cartões de papel por organização, loading/erro/retry e sessão ativa |
| `pages/Today.tsx` | faixa de contexto, 4 stats, fila com número/roteiro/ações, gráfico de churn, turmas em alerta, atalhos |
| `pages/Students.tsx` | busca com debounce 300ms, faixa, unidade, paginação 25, tabela hairline e drawer |
| `pages/MapPage.tsx` | 4 stats, churn 6m (área), modalidades, tempo de casa, heatmap dia×hora em escala de maré, tabela de turmas |
| `pages/Recovery.tsx` | contatados/recuperados/conversão/R$, barras semanais, conversão por motivo, últimas ações |
| `pages/Settings.tsx` | organização/unidades, limites, 6 pesos com soma, combo/thresholds, e-mail de segunda, importação CSV com preview e histórico |

## Decisões visuais

- **Conceito: farol de bairro.** Papel quente (`ink-50`), breu (`ink-900`), maré
  (`brand-600`) e luz âmbar (`beam-500`). Editorial e humano — não “fintech”, não
  dashboard de template.
- **Tipografia é a marca.** Títulos, números-herói, nome do aluno e preços em Fraunces
  (`font-display`). Interface, tabelas e corpo em Manrope. Rótulos pequenos, coordenadas,
  status e metadados em JetBrains Mono caixa alta com tracking largo.
- **Papel, não vidro.** Fundo `ink-50`; cards `#FFFDF8` com borda hairline `ink-100`,
  raio 12px e sombra quase invisível. Zero glassmorphism, zero gradiente colorido em botão
  ou card. O único gradiente permitido é a área dos gráficos e o feixe do farol.
- **A luz é âmbar e é escassa.** `beam` aparece no feixe do logo, no sublinhado do hero,
  no valor em risco e em um detalhe por tela. O botão primário é sempre `brand-600` (maré);
  nunca âmbar.
- **Numeração e assimetria.** Landing em grid de 12 colunas com blocos deslocados, seções
  `01 —` a `05 —` em mono, réguas de 1px e coordenadas `25°25'S · 49°16'W` no hero e no
  rodapé. Nada centralizado por padrão.
- **Sidebar/topbar.** Sidebar `ink-900` com marca `tone="bone"`, seções em mono 9px e item
  ativo com traço âmbar de 2px + fundo `white/6`. Topbar em papel sólido (sem blur), org em
  Manrope 14px, metadados mono e busca com atalho `/`. Em < 1024px a sidebar vira faixa
  horizontal no topo.
- **Tabelas.** Sem zebra. Cabeçalho mono caixa alta, hairline entre linhas, hover
  `ink-50/60`, números com `tabular-nums`.
- **Gráficos.** Recharts sem animação (captura estável). Linha `brand-600` 2px, benchmark
  tracejado `ink-300`, área com gradiente vertical de `brand` para transparente, eixos em
  mono 10px `ink-500`, grid horizontal `ink-100` e nenhum grid vertical.
- **Heatmap.** Escala de maré `brand-100` → `brand-700`; legenda em mono; ponto vermelho
  quando há aluno de risco alto na faixa.
- **E-mail de segunda.** Seção independente em Ajustes (`EmailSettingsSection`): status,
  próximo envio, provider, destinatários em chips, agenda, prévia em iframe `srcDoc` e
  histórico. `provider === "preview"` sempre avisa que o arquivo vai para
  `server/data/outbox/`. A prévia não usa `window.confirm`: o envio tem confirmação inline.
- **Contraste AA.** Em papel, texto pequeno usa no mínimo `ink-500`; `ink-400` fica para
  ícones, separadores decorativos e superfícies escuras. Âmbar de valor usa `beam-700`
  sobre papel. Foco visível global em `brand-500` e `aria-label` em todo botão de ícone.
- **Microcopy.** Verbos no imperativo, datas relativas até 30 dias, moeda sem centavos
  quando inteira. Erros sempre em português com “Tentar de novo”; nunca “Ops”.

## Como estender

1. **Nova tela do app:** use `PageHeader` com `eyebrow` curto, título Fraunces e subtítulo
   Manrope. O conteúdo principal é um `.card` ou `table-farol`; não empilhe cards dentro
   de cards — use réguas, faixas e listas.
2. **Novo cartão/bloco:** reutilize `.card`, `.card-flat`, `.rule`, `.coord` e `.label`.
   Não crie sombra nova nem gradiente. Se precisar de um destaque de luz, use `beam` em um
   único elemento.
3. **Novo componente:** copie a linguagem dos existentes — rótulo mono 9–9.5px,
   corpo 11.5–13px, valor display Fraunces com `tabular-nums`, borda `ink-100`, raio 6–12px.
4. **Nova seção da landing:** mantenha a numeração editorial (`06 —`…), o grid de 12
   colunas e a copy de `docs/BRAND.md`. Não invente números, depoimentos ou logos.
5. **Novo gráfico:** importe `ChartTooltip`, use `brand-600` para a série principal,
   `ink-300` tracejado para benchmark, `ink-100` no grid horizontal e mono nos eixos.
6. **Novo campo de e-mail:** comece por `shared/contracts.ts` e `lib/api.ts`; depois
   estenda `EmailSettingsSection`. A seção é autossuficiente e não interfere no restante de
   Ajustes.
7. **Mobile:** a sidebar colapsa em faixa de navegação; tabelas rolam dentro do card. Nunca
   introduza scroll horizontal na página.

## Atalhos

| Atalho | Onde | Efeito |
|---|---|---|
| `J` / `K` | Hoje | move o foco pela fila (com destaque visual e scroll) |
| `Enter` | Hoje | abre a ficha do aluno focado |
| `R` | Hoje | registra `returned` no aluno focado (otimista) |
| `/` | app inteiro | foca a busca da topbar (ignora inputs) |
| `Esc` | drawer / action sheet | fecha a camada ativa (o sheet tem prioridade) |
| `Tab` / `Shift+Tab` | drawer / sheet | foco preso dentro da camada |

Atalhos de linha são ignorados quando o foco está em inputs/textarea/select e quando há
drawer/sheet aberto. Enter/R não sequestram ativação nativa de botões/links.

## Estados cobertos

| Tela | Loading | Erro | Vazio |
|---|---|---|---|
| SignIn | dois cards skeleton | cartão branco com causa + “Tentar de novo” | mensagem “Nenhuma organização…” |
| Hoje | silhueta do contexto, stats, 5 linhas e coluna direita | card “Não foi possível carregar a fila” + retry | “Nenhum aluno em risco alto. Sua fila está limpa.”, turmas sem alerta, série sem histórico |
| Alunos | 8 linhas skeleton na silhueta da tabela | card com erro + retry | com filtros (“Nenhum aluno com esses filtros”) e sem base (“Importe o CSV”) |
| Ficha | header/body skeleton | erro + retry/fechar | histórico, financeiro e ações com texto próprio |
| Mapa | skeletons por bloco | erro de página + retry | cada gráfico/tabela tem vazio próprio |
| Recuperação | stats/gráfico/lista skeletons | erro + retry | gráfico, motivos e últimas ações vazios |
| Ajustes | skeletons de org/pesos/e-mail/histórico | erro + retry em cada bloco | unidades, histórico e prévia vazios; validações de soma/limites/combo; destinatários e agenda com validação |
| E-mail de segunda | skeleton de status/destinatários/histórico | bloco de agenda e histórico com retry | “Nenhum envio registrado ainda”, sem destinatários, prévia com erro/retry |

Ações rápidas e o registro pela ficha são **otimistas**: a linha muda na hora, o toast
confirma e, em falha, o estado anterior é restaurado. A ficha recarrega depois do POST.
Não há spinner de tela cheia nem tela em branco.

## Integração de dados

Todas as rotas de `/api` de `docs/API.md` usadas via `lib/api.ts`:
`listOrgs`, `signIn`, `getDashboard`, `getQueue` (disponível), `listStudents`,
`getStudent`, `createAction`, `listActions` (disponível), `getMap`, `getRecovery`,
`getSettings`, `updateWeights`, `previewImport`, `commitImport`, `getEmailSettings`,
`updateEmailSettings`, `getEmailPreview`, `sendEmail` e `getEmailLog`.
A camada de dados não usa `any`; erros viram `ApiClientError` com status, código e detalhe.

O bloco de e-mail segue `EmailSettingsResponse`/`EmailLogEntry`: `provider === "preview"`
significa que nenhum `RESEND_API_KEY` está configurado e o HTML/texto é gravado em
`server/data/outbox/`; a interface avisa isso na própria seção e no rodapé da prévia.
O histórico mostra as últimas 5 execuções e recarrega após cada envio.

## Acessibilidade

- Foco visível global (anel `brand-500` de 2px) e foco customizado na fila.
- `aria-label` em todos os botões de ícone; ícones decorativos com `aria-hidden`.
- Drawer e action sheet com `role="dialog"`, `aria-modal`, foco preso, Esc e restauração
  do foco ao fechar. `body` travado durante a ficha.
- Modal da prévia de e-mail com `role="dialog"`, `aria-labelledby`, Esc, foco inicial no
  fechar e `body` travado; iframe com `title` e `sandbox="allow-same-origin"`.
- Toggle de e-mail com `role="switch"` e `aria-checked`; chips de destinatários têm botão
  de remover com `aria-label`.
- Tabelas com `<th>` semânticos; linhas de Alunos abrem com Enter/Espaço.
- Risco sempre com texto além da cor; números em colunas com `tabular-nums`.
- Texto pequeno em papel usa no mínimo `ink-500`; `ink-400` só em superfícies escuras,
  ícones e separadores decorativos.
- Tabs da ficha com `role="tab"` e `aria-selected`; FAQ usa `<details>` nativo.

## Verificação feita

- `npx tsc -p web/tsconfig.json --noEmit` ✅
- `npx vite build --config web/vite.config.ts` ✅ (só o aviso de chunk > 500 kB)
- `npm run qa:ui` contra o servidor real em `3366`: **10/10 telas OK**, incluindo
  landing, entrar, Hoje, ficha, Alunos, Mapa, Recuperação, Ajustes, mobile e Idiomas.
- Fluxo de e-mail exercitado no navegador: alternar ativo, salvar, abrir prévia, confirmar
  envio em modo `preview`, toast e atualização do histórico (arquivo em `server/data/outbox/`).
- Layout verificado em 1440×1000 e 390×844 sem overflow horizontal.
- Nenhum texto `lorem`, `TODO` ou placeholder de conteúdo na interface.

## Pendências e pontos de atenção

1. **E-mail na tabela de Alunos.** `QueueItem` (contrato de `/students`) não expõe `email`;
   a segunda linha da coluna Aluno mostra unidade · turma. O e-mail completo aparece na
   ficha (`StudentDetail`). Se o servidor passar a incluir `email` no item da lista, é só
   trocar a linha secundária.
2. **Modo prévia.** Sem `RESEND_API_KEY`, o envio real grava um `.html` em
   `server/data/outbox/` e o histórico registra `status: "preview"`. Isso é esperado e está
   sinalizado na interface; não é falha de envio.
3. **Bundle.** O build gera um chunk de ~846 kB por causa de Recharts. Funciona, mas pode
   ser dividido com `React.lazy` por rota/chart se o deploy exigir.
4. **Mobile.** A sidebar colapsa para uma faixa de navegação no topo. Se o produto quiser
   um slide-over com backdrop, é uma evolução do `AppShell`, sem impacto nas páginas.
5. Não foram adicionados testes automatizados ao repositório nesta entrega; os scripts
   temporários de captura usados na validação foram removidos.
