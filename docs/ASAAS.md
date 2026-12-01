# Asaas — cobrança do Farol e recebíveis

> Integração **pré-pronta**. Sem `ASAAS_API_KEY`, tudo roda em **modo mock**: nenhuma
> cobrança real, nenhum cliente criado e nenhum cartão tocado.

## 1. Escopo desta integração

Hoje o Asaas é usado para a **assinatura do Farol** (o Farol cobrando a academia).

O módulo de **recebíveis da academia** é somente leitura e continua alimentado por CSV do
ERP/financeiro do cliente. Uma futura integração por conta Asaas da academia exigiria:

- API key por organização, criptografada em repouso;
- consentimento e contrato de operador;
- sincronização de clientes, cobranças e recebimentos;
- webhook por tenant;
- tratamento de falhas e reconciliação.

Isso não entra no MVP. O caminho seguro é CSV agora, conector depois.

## 2. Variáveis

```env
ASAAS_API_KEY=
ASAAS_ENV=sandbox
ASAAS_BASE_URL=https://sandbox.asaas.com/api/v3
ASAAS_WEBHOOK_TOKEN=
ASAAS_COMPANY_DOCUMENT=
```

- `ASAAS_API_KEY` vazia → mock.
- `ASAAS_ENV=production` usa `https://api.asaas.com/v3` quando `ASAAS_BASE_URL` não existe.
- `ASAAS_COMPANY_DOCUMENT` é fallback de CPF/CNPJ no checkout quando a requisição não envia.
- `ASAAS_WEBHOOK_TOKEN` é comparado ao header `asaas-access-token`.

## 3. Fluxo de cobrança

1. O gestor abre **Ajustes → Plano e cobrança**.
2. `GET /api/billing/status` mostra trial/mock/active/past_due.
3. `POST /api/billing/checkout`:
   - **Mock:** grava `billing_status='mock'`, IDs `mock_cus_*`/`mock_sub_*` e devolve um
     link local. Nenhuma chamada externa.
   - **Real:** cria cliente e assinatura mensal no Asaas e grava
     `asaas_customer_id`/`asaas_subscription_id`. A fatura é emitida pelo Asaas.
4. O Asaas chama `POST /api/webhooks/asaas` a cada evento.
5. O webhook atualiza `organizations.billing_status` e grava `billing_events` para
   idempotência.

## 4. Webhook

URL:

```
https://sua-api/api/webhooks/asaas
```

Header:

```
asaas-access-token: <ASAAS_WEBHOOK_TOKEN>
```

Eventos mapeados:

| Evento | Status do Farol |
|---|---|
| `PAYMENT_RECEIVED`, `PAYMENT_CONFIRMED` | `active` |
| `PAYMENT_OVERDUE` | `past_due` |
| `PAYMENT_REFUNDED`, `PAYMENT_CHARGEBACK` | `past_due` |
| `SUBSCRIPTION_DELETED`, `PAYMENT_DELETED` | `cancelled` |

O `external_id` do evento é único em `billing_events`. Evento repetido devolve
`{ ok: true, duplicate: true }` e não altera nada.

## 5. Segurança

- Nunca logue a API key.
- Não armazene cartão; o checkout é do Asaas.
- Em produção, `ASAAS_WEBHOOK_TOKEN` é obrigatório; sem ele o webhook responde 401.
- O webhook é público por natureza, mas valida o token e é idempotente.
- O checkout exige `document` (ou `ASAAS_COMPANY_DOCUMENT`) e e-mail.
- O Farol não movimenta dinheiro do cliente; só cobra a própria assinatura.

## 6. Teste local

Sem chave:

```bash
npm run qa:billing
```

O teste cobre:

- checkout mock;
- status mock;
- webhook `PAYMENT_RECEIVED` → `active`;
- idempotência;
- token errado → 401;
- `PAYMENT_OVERDUE` → `past_due`.

Com curl:

```bash
curl -X POST http://localhost:3333/api/billing/checkout \
  -H "Authorization: Bearer demo:acad-movimento" \
  -H "Content-Type: application/json" \
  -d '{"plan":"Rede"}'

curl -X POST http://localhost:3333/api/webhooks/asaas \
  -H "Content-Type: application/json" \
  -H "asaas-access-token: SEU_TOKEN" \
  -d '{"id":"evt_1","event":"PAYMENT_RECEIVED","payment":{"externalReference":"acad-movimento"}}'
```

## 7. Ir para produção

1. Criar conta no Asaas e gerar API key.
2. Configurar `ASAAS_API_KEY`, `ASAAS_ENV=production` e `ASAAS_BASE_URL`.
3. Cadastrar o webhook no painel do Asaas com o token.
4. Testar em sandbox primeiro.
5. Confirmar que `billing_events` recebe os eventos.
6. Só então divulgar checkout para clientes.

## 8. Limitações atuais

- Não há checkout hospedado próprio; a fatura/assinatura é do Asaas.
- Não há parcelamento, cupom ou trial automático no Asaas.
- Não há sincronização de recebíveis da academia via Asaas.
- O status é atualizado por webhook; se o webhook falhar, o painel pode ficar defasado.
  Próximo passo: job de reconciliação `GET /subscriptions/:id`.
