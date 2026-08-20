# Client demo — consuming Llavero

Minimal examples of how an application consumes the Llavero gateway
**without knowing the real credentials** of the providers.

Included demos:

| Demo | Provider | Driver | File |
|------|----------|--------|------|
| OpenAI | api.openai.com | `bearer` | `src/openai.mjs` |
| MercadoPago | api.mercadopago.com | `bearer` | `src/mercadopago.mjs` |
| Firebase / Google | www.googleapis.com | `oauth2` (refresh→access) | `src/google-oauth.mjs` |
| Stripe | api.stripe.com | `bearer` | `src/stripe.mjs` |
| Amazon S3 | s3.amazonaws.com | `aws-sigv4` | `src/aws-s3.mjs` |
| API-Key | httpbin.org | `api-key` (header) | `src/api-key.mjs` |

**English** | [Español](README.es.md)

## Requirements

- Llavero running (`npm run dev` in the root repo, or `docker compose up -d`).
- Node.js 22+ (demos use native `fetch`, zero dependencies).

## 1. Provisioning

```bash
cd examples/client-demo
npm run provision
```

This creates (idempotently) via Admin API:

- the demo services (with **placeholder** credentials),
- the `dev` environment for each, plus its credential attachment,
- the `client-demo` client with broad policies,
- an `llv_dev_*` token → saved to `.env`.

> If your Llavero has `LLAVERO_ADMIN_KEY`, export it first:
> `export LLAVERO_ADMIN_KEY=your-key`.

## 2. Real secrets

Credentials are created with placeholders (`REEMPLAZA`). Replace them from the
dashboard (`/dashboard/services`) or the Admin API (`POST /admin/credentials`).
Without them, demos will show the upstream error (unauthorized, etc.) —
which also proves the call does arrive signed at the provider.

## 3. Run the demos

```bash
npm run demo:openai       # POST /v1/responses + GET /v1/models
npm run demo:mercadopago  # payment_methods + sandbox payment creation
npm run demo:google       # Firebase Identity Toolkit + OAuth userinfo
npm run demo:stripe       # products + balance
npm run demo:aws-s3       # PUT/GET object (SigV4 signature); export S3_BUCKET=your-bucket
npm run demo:api-key      # httpbin reflects the injected X-Api-Key header
```

## What it demonstrates

1. The app only knows `llv_dev_*` (in `.env`).
2. The real secret (sk-..., APP_USR-..., AWS keys, refresh token) lives encrypted in Llavero.
3. Every request goes: authentication → policy → environment → decrypted credential → driver → upstream.
4. In `demo:google`, Llavero performs the full OAuth2 flow (refresh_token → access_token → request)
   every time the access token expires.

To revoke the demo token: Dashboard → Clients → Revoke, or
`POST /admin/tokens/<id>/revoke`.
