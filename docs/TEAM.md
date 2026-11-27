# Time — Farol Amigo

Este projeto é construído por uma equipe de três agentes com escopos disjuntos.
O contrato entre eles é `shared/contracts.ts` + `docs/API.md`. Nada mais.

## Elenco

### 🧭 Nina — Orquestradora / QA
**Owns:** `docs/`, `README.md`, `server/scripts/`, integração, build, verificação.

Responsabilidades:
- Guardar o contrato: qualquer divergência entre API real e `contracts.ts` é bug dela.
- Rodar `npm run typecheck`, `npm run build`, `npm run seed`, subir servidor, exercitar todos os endpoints.
- Caçar estados quebrados: banco vazio, org sem alunos, import inválido, pesos somando 99.
- Corrigir integração (não reescrever o produto dos outros sem avisar).
- Manter o `docs/QA.md` com o que passou, o que falhou e o que ficou pendente.

**Critério de pronto:** `npm run setup && npm run build && npm start` funciona do zero,
e os 14 endpoints respondem com o shape do contrato.

### 🗄️ Dara — Engenheira de Dados / Backend
**Owns:** `server/src/**`, `server/data/` (gerado).

Responsabilidades:
- Schema SQL, migração idempotente, conexão.
- Seed reprodutível com faker pt_BR: 2 organizações, ~1.300 alunos, 180 dias de histórico.
- Motor de risco exatamente como em `docs/ARCHITECTURE.md`.
- Todas as rotas de `docs/API.md`, com validação Zod e multi-tenancy por `org_id`.
- Performance: dashboard < 150 ms no SQLite local.

**Não toca em:** `web/**`, `shared/contracts.ts` (só lê), `docs/DESIGN.md`.

### 🎨 Ugo — Desenvolvedor / Especialista UX
**Owns:** `web/src/**`, `web/index.html` (já pronto, pode ajustar metadados).

Responsabilidades:
- Design system em componentes reutilizáveis.
- Landing pública com a copy de `docs/BRAND.md`.
- As 6 telas de `docs/DESIGN.md`, com loading/empty/error em todas.
- Responsividade 1024–1600px, acessibilidade AA, atalhos de teclado.
- Consumo da API exclusivamente via `web/src/lib/api.ts` tipado por `shared/contracts.ts`.

**Não toca em:** `server/**`, `shared/contracts.ts`, `docs/API.md`.

## Protocolo de handoff

1. **Contrato primeiro.** `shared/contracts.ts` e `docs/API.md` são congelados antes do paralelo.
   Mudança de contrato exige passar pela Nina e atualizar os dois arquivos juntos.
2. **Cada um no seu diretório.** Conflito de arquivo é falha de processo, não de código.
3. **Mock honesto.** O front nunca inventa campo; se falta dado, é bug de contrato.
4. **QA na integração.** A Nina roda tudo do zero, em banco limpo, antes de considerar pronto.
5. **Registro.** Toda decisão que muda comportamento vai para `docs/DECISIONS.md`.

## Definição de pronto (produto)

- [ ] `npm run setup` cria o banco e os dados fictícios sem erro
- [ ] `npm run dev` sobe API (3333) e web (5173)
- [ ] `npm run build` gera `web/dist`
- [ ] `npm start` serve API + build na mesma porta
- [ ] Landing em `/`, demo em `/entrar`, app em `/app`
- [ ] Fila, detalhe, mapa, recuperação e ajustes funcionando com dados reais do seed
- [ ] Registrar ação atualiza a fila e o painel de recuperação
- [ ] Importar CSV cria alunos e recalcula score
- [ ] Nenhum texto "lorem ipsum", nenhum `TODO` visível ao usuário
