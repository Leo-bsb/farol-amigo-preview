# Deploy e custos — Farol Amigo

> Objetivo: ficar em **R$ 0** até o primeiro cliente pagante e ter um caminho claro
> para o primeiro piloto real.

## 1. Modo gratuito (antes do primeiro cliente)

| Camada | O que usar | Custo |
|---|---|---|
| Front | **Cloudflare Pages** com prévia estática | R$ 0 |
| API | Local (`npm run dev`) durante demonstrações | R$ 0 |
| Banco | SQLite local (`server/data/farol.db`) | R$ 0 |
| E-mail | Modo prévia em disco (sem Resend) | R$ 0 |
| Cobrança | Asaas em modo **mock** (sem chave) | R$ 0 |

O deploy gratuito é a **prévia estática**: o Cloudflare Pages serve o front e um snapshot
do seed. Ações, treino, financeiro e cobrança são simulados em memória. Isso é suficiente
para demonstrar, prospectar e fechar o primeiro piloto.

### Cloudflare Pages

Dashboard do Pages:

- **Build command:** `npm ci && npm run build:pages`
- **Output directory:** `web/dist`
- **Env:** `VITE_STATIC_DEMO=1`, `VITE_BASE_PATH=/`, `NODE_VERSION=24` (o seed usa
  `node:sqlite` e exige Node 22.5+).

Ou via CLI:

```bash
npm ci
npm run build:pages
npx wrangler pages deploy web/dist --project-name=farol-amigo
```

Arquivos de apoio:

- `wrangler.toml`
- `web/public/_redirects` (fallback do SPA)
- `web/public/_headers` (cache de assets)
- `.github/workflows/deploy-pages.yml` (opcional, com secrets `CLOUDFLARE_API_TOKEN` e
  `CLOUDFLARE_ACCOUNT_ID`)

## 2. Primeiro piloto pago (API real)

Quando houver 1 academia pagando, o caminho mais barato é:

| Camada | Opção | Observação |
|---|---|---|
| Front | Cloudflare Pages normal (sem `VITE_STATIC_DEMO`) | `VITE_API_BASE_URL` aponta para a API |
| API | Fly.io ou Render com Docker | use o `Dockerfile` do repo |
| Banco | SQLite em volume persistente | simples e barato para 1–10 clientes |
| E-mail | Resend (free tier) | só quando quiser envio real |
| Cobrança | Asaas sandbox → produção | modo mock até ter CNPJ/chave |

### Variáveis mínimas da API

```env
NODE_ENV=production
PORT=3333
SCHEDULER=off
APP_TIMEZONE=America/Sao_Paulo
FAROL_DB_PATH=/data/farol.db
CORS_ORIGIN=https://seu-projeto.pages.dev
APP_URL=https://app.seudominio.com.br
```

O front precisa ser buildado com:

```env
VITE_API_BASE_URL=https://sua-api.fly.dev
VITE_BASE_PATH=/
```

### Docker

```bash
docker build -t farol-amigo .
docker run -p 3333:3333 -v farol_data:/data --env-file .env farol-amigo
```

O volume em `/data` é obrigatório para não perder o SQLite.

### Fly.io

```bash
fly launch --no-deploy
fly volumes create farol_data --size 1
fly secrets set CORS_ORIGIN=https://seu-projeto.pages.dev
fly deploy
```

Ajuste `app` e `primary_region` em `fly.toml`. Confira os limites gratuitos atuais antes
de assumir custo zero.

### Render

O `Dockerfile` funciona no Render. Para SQLite, é necessário disco persistente; o plano
gratuito do Render não garante disco. Se usar free tier, trate como ambiente de demo:
o banco pode ser recriado a cada deploy.

## 3. Produção real (quando houver receita)

| Bloco | Mudança | Por quê |
|---|---|---|
| Banco | Postgres (Neon/Supabase/RDS) | backup, HA, múltiplas instâncias |
| Auth | Supabase Auth/JWT + RLS | hoje o token demo é forjável |
| Billing | Asaas produção + webhook | cobrança recorrente |
| E-mail | Resend com domínio verificado | entrega e reputação |
| Observabilidade | request ID, logs, Sentry/Uptime | falha descoberta antes do cliente |
| Rate limit | Redis/Upstash ou limitador do host | o atual é em memória/single-node |
| LGPD | política, DPA, export/delete | obrigatório com dado real |
| CI/CD | GitHub Actions + migrations | regressão silenciosa |

## 4. Custos por etapa

Valores de referência; confirme os preços atuais de cada provedor.

| Etapa | Stack | Custo mensal esperado |
|---|---|---|
| Demo/prospecção | Pages + local | **R$ 0** |
| 1º piloto | Pages + Fly/Render pequeno + volume | ~R$ 0–30 (free/baixo uso) |
| 3–10 clientes | API pequena + volume + Resend | ~R$ 30–120 |
| 10–50 clientes | Postgres gerenciado + API + observabilidade | ~R$ 150–500 |
| 50+ clientes | HA, backups, suporte, CDN | proporcional à receita |

A cobrança do Asaas é por transação; confira a tabela vigente. O modo mock não gera
custo nem cobrança.

## 5. Enxugar custos

1. **Não hospede API antes do primeiro piloto.** Use a prévia estática.
2. **Mantenha `SCHEDULER=off`** até haver cliente real; o e-mail de segunda pode ser
   disparado manualmente.
3. **Resend só com domínio verificado e destinatários reais.** Sem chave, o modo prévia
   grava HTML em disco.
4. **Asaas em mock** até ter CNPJ/conta. Nenhuma cobrança real sem `ASAAS_API_KEY`.
5. **Snapshot estático enxuto:** a prévia inclui só os ~106 alunos acionáveis; não a base
   inteira. Mantenha assim.
6. **Cache agressivo** para assets com hash (`_headers` e Express).
7. **Code splitting** já separa Recharts; não importe gráficos na landing.
8. **SQLite + volume** é mais barato que Postgres até ~10–20 clientes.
9. **Uma instância** até precisar de HA; scheduler single-node é suficiente no começo.
10. **Não construa contas a pagar/contabilidade.** Integre com ERP quando o cliente pedir.

## 6. Checklist antes do primeiro cliente real

- [ ] Trocar auth demo por login real.
- [ ] Definir `CORS_ORIGIN`, `APP_URL` e `APP_TIMEZONE`.
- [ ] Backup do SQLite/volume ou migrar para Postgres.
- [ ] Ativar rate limit distribuído ou do host.
- [ ] Configurar Resend e domínio.
- [ ] Configurar Asaas sandbox e testar webhook.
- [ ] Política de privacidade, DPA e export/delete.
- [ ] Monitoramento de uptime e erro.
- [ ] Rodar `npm run qa`, `qa:problems`, `qa:training`, `qa:finance`, `qa:billing`,
      `qa:ui` e `qa:flow`.
- [ ] Revisar `npm audit`.
