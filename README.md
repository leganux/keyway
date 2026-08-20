<p align="center">
  <img src="images/portada-en.png" alt="Llavero" width="100%"/>
</p>

<p align="center">

  &nbsp;&nbsp;
  <img src="images/storitime.png" alt="by Storitime" />
</p>

  <img src="images/logo.png" alt="Llavero Logo" height="80"/>

# Llavero

**Credential-Aware Reverse Proxy / Secret Injection Gateway** in Node.js + TypeScript.

**English** | [Español](README.es.md)

> 🚀 **New here?** Follow the step-by-step tutorial (for dummies): [docs/TUTORIAL.md](docs/TUTORIAL.md)

## The problem

Your applications need to call third-party APIs (OpenAI, Stripe, AWS...), which means
**scattering real credentials** across repos, environment variables, and services.
Rotating a key means touching everything; auditing who uses it is impossible; leaking it is a disaster.

## The solution

Applications call **Llavero** with an internal token (`llv_*`).
Llavero authenticates the consumer, checks permissions, **decrypts the real credential in memory**,
signs/modifies the request with an **auth driver**, and forwards it to the provider.
**The real secret never leaves Llavero**: not in responses, not in logs, not in the API.

```
Application
    │  Authorization: Bearer llv_dev_xxx
    ▼
Llavero ── validate token ── policy (deny by default) ── resolve service/environment
    │── decrypt credential (AES-256-GCM) ── auth driver (bearer/oauth2/aws-sigv4...)
    ▼
External API          (the real secret only travels to the registered hostname)
```

## Features

- **Reverse proxy with native streaming** (SSE, NDJSON, uploads/downloads without buffering).
- **Transparent WebSocket proxy** (driver-authenticated handshake + bidirectional tunnel).
- **6 swappable auth drivers**: `bearer`, `api-key`, `basic`, `cookie`, `oauth2` (refresh flow with cache), `aws-sigv4` — hot enable/disable.
- **AES-256-GCM encrypted credentials**; master key only in memory (`LLAVERO_MASTER_KEY`).
- **Internal tokens** `llv_<env>_*` — SHA-256 only in DB; shown once.
- **Deny-by-default policies** per client/service/environment/method/path.
- **Environments and aliases**: `openai-current` can retarget from staging to production without touching clients.
- **Plugins** (before/after/onError hooks) with an example `RateLimitPlugin`.
- **Audit** for every request (client, service, env, method, path, status, latency).
- **Security**: SSRF guard, no redirect-following, header sanitization, log redaction.
- **Admin API + SSR Dashboard** to operate without touching the database.

## Stack

Node.js 24+ · TypeScript · Fastify · SQLite (better-sqlite3) · Drizzle ORM · node:crypto · Undici · Pino · Zod · ws · Docker

## Quickstart (local)

Requires: Node.js 22+ (24 recommended).

```bash
npm install

# 1. Master key (required in production; ephemeral one is generated in dev)
export LLAVERO_MASTER_KEY=$(openssl rand -hex 32)

npm run dev    # http://localhost:3000
```

### 2. Provision (Admin API)

```bash
ADMIN=localhost:3000/admin

# Service (upstream)
curl -s -X POST $ADMIN/services -H 'content-type: application/json' -d '{
  "name": "OpenAI", "slug": "openai",
  "baseUrl": "https://api.openai.com", "authDriver": "bearer"
}'
# → keep the returned "id"

# Environment
curl -s -X POST $ADMIN/environments -H 'content-type: application/json' \
  -d '{"serviceId":"<service-id>","name":"staging"}'
# → keep the environment "id"

# Credential (auto-encrypted; never shown again)
curl -s -X POST $ADMIN/credentials -H 'content-type: application/json' \
  -d '{"serviceId":"<service-id>","name":"primary","secret":{"token":"sk-real-openai-key"}}'
# → keep the credential "id"
```

Attach the credential to the environment from the dashboard (`/dashboard/services/<id>`),
the CLI (`llavero environments attach`), or the API (`POST /admin/environments/:id/credential`).

```bash
# Client (your consumer application)
curl -s -X POST $ADMIN/clients -H 'content-type: application/json' -d '{"name":"my-backend"}'

# Internal token — SHOWN ONLY ONCE
curl -s -X POST $ADMIN/clients/<client-id>/tokens -H 'content-type: application/json' \
  -d '{"environment":"stg"}'
# → {"token":"llv_stg_...", ...}  save it

# Policy (without an explicit policy EVERYTHING is rejected: deny by default)
curl -s -X POST $ADMIN/policies -H 'content-type: application/json' -d '{
  "clientId":"<client-id>", "serviceId":"<service-id>",
  "environments":["staging"], "methods":["POST"], "paths":["/v1/*"]
}'
```

### 3. First request through the gateway

```bash
curl -X POST localhost:3000/gateway/openai/v1/responses \
  -H 'Authorization: Bearer llv_stg_...' \
  -H 'x-llavero-env: staging' \
  -H 'content-type: application/json' \
  -d '{"model":"gpt-5","input":"hello"}'
```

Llavero turns it into `https://api.openai.com/v1/responses` with
`Authorization: Bearer sk-real-openai-key` — your app never knows that key.

> Alternative to the header: create an **alias** (`openai-current` → openai/staging) and call
> `/gateway/openai-current/v1/responses` with no `x-llavero-env`.

## Docker

```bash
export LLAVERO_MASTER_KEY=$(openssl rand -hex 32)
export LLAVERO_ADMIN_KEY=$(openssl rand -hex 24)   # enables /admin and /dashboard in prod
docker compose up -d
```

SQLite persists in the `llavero-data` volume (`/data/llavero.sqlite`).
Migrations are applied automatically on startup.

## Dashboard

`http://localhost:3000/dashboard` — minimal SSR over the same managers as the API:
Services (create, environments, credentials), Aliases (create/retarget), Clients (tokens),
Policies, Audit.

**Dashboard access**: login form with `LLAVERO_ADMIN_KEY` **or an `llv_*` token from a client
marked as admin** (`isAdmin`). Successful login sets an `HttpOnly` cookie (the credential
never travels in URLs). A token from a non-admin client is rejected. In production without
`LLAVERO_ADMIN_KEY` the whole control plane returns 503.

## SDK + CLI

- **[sdk/](sdk/README.md)**: `LlaveroClient` to operate the full control plane (Admin API)
  and execute through the gateway. Zero dependencies.
- **[cli/](cli/README.md)**: Commander-based CLI on top of the SDK. `llavero config` (saves
  url + admin key in `~/.llavero/config.json`), commands `services|environments|
  credentials|aliases|clients|policies|audit|drivers|plugins` and `call` (gateway, streaming to stdout).

```bash
cd cli && npm install
node cli.mjs config
node cli.mjs call openai /v1/models --env dev --token llv_dev_...
```

## Client demo (examples/client-demo)

Minimal project consuming the gateway with an `llv_*` token
(zero dependencies, native `fetch`):

```bash
cd examples/client-demo
npm run provision        # creates services/clients/policies/token via Admin API
npm run demo:openai      # OpenAI (bearer)
npm run demo:mercadopago # MercadoPago (bearer)
npm run demo:google      # Firebase/Identity Toolkit + userinfo (oauth2)
npm run demo:stripe      # Stripe (bearer)
npm run demo:aws-s3      # PUT/GET object signed (aws-sigv4)
npm run demo:api-key     # httpbin reflects the injected header (api-key)
```

See [examples/client-demo/README.md](examples/client-demo/README.md).

## Configuration

| Variable | Description | Default |
|----------|-------------|---------|
| `LLAVERO_MASTER_KEY` | AES-256-GCM key, 64 hex (`openssl rand -hex 32`). Never persisted | ephemeral in dev/test, **required in prod** |
| `LLAVERO_ADMIN_KEY` | Admin API/Dashboard key (min 16). Empty → open in dev/test, 503 in prod | — |
| `LLAVERO_PORT` | HTTP port | `3000` |
| `LLAVERO_HOST` | Listen host | `0.0.0.0` |
| `DATABASE_URL` | SQLite path (`:memory:` for tests) | `./data/llavero.sqlite` |
| `LOG_LEVEL` | Pino level | `info` |
| `NODE_ENV` | `development` \| `test` \| `production` | `development` |

## Credentials per driver (`secret` field)

| Driver | `authDriver` | secret |
|--------|--------------|--------|
| Bearer | `bearer` | `{ "token": "sk-..." }` |
| API Key | `api-key` | `{ "apiKey": "..." }` + driverConfig `{ "location": "header\|query", "name": "X-API-Key" }` |
| Basic | `basic` | `{ "username": "...", "password": "..." }` |
| Cookie | `cookie` | `{ "cookie": "session=..." }` |
| OAuth2 | `oauth2` | `{ "clientId", "clientSecret", "refreshToken", "tokenEndpoint" }` |
| AWS SigV4 | `aws-sigv4` | `{ "accessKeyId", "secretAccessKey", "region", "service" }` |

## Example seeds

```bash
npm run seed   # creates openai, stripe, mercadopago, google (oauth2) and aws-s3
               # with dev/staging/production environments and PLACEHOLDER credentials
               # (idempotent; replace placeholders with real secrets)
```

## Security (invariants)

- Encryption at rest (AES-256-GCM) and master key only in memory.
- Internal tokens as SHA-256 hash; never in plaintext.
- Upstream allowlist: the target URL ALWAYS derives from `service.baseUrl`; paths pointing to another origin → 400.
- Redirect-following disabled: a 3xx is returned to the client unfollowed (credential never travels to another hostname).
- Deny-by-default policies.
- Control plane auth: dashboard login (admin key or admin-client `llv_*` token) with `HttpOnly` cookie; Admin API via `x-llavero-admin-key` header. No credentials in URLs.
- Redaction of `authorization`, `cookie`, `set-cookie`, `x-api-key`, `*_secret`, `*_token`, `password` in all logs.
- No endpoint returns credential material (metadata only).

## Project status

| Phase | Content | Status |
|-------|---------|--------|
| **1** | Bootstrap: TypeScript, Fastify, Drizzle, SQLite, Pino, Zod, Vitest, Docker, `/health` `/ready`, migrations | ✅ |
| **2** | Services, Environments, Credentials, AES-256-GCM, Repositories | ✅ |
| **3** | Clients, `llv_*` tokens, Policy Engine | ✅ |
| **4** | AuthDriver interface, Registry, Bearer/ApiKey/Basic | ✅ |
| **5** | HTTP Gateway, Route Resolver, Header Sanitizer, Upstream Client, Streaming | ✅ |
| **6** | WebSocket proxy | ✅ |
| **7** | Cookie/OAuth2/AWS SigV4 drivers | ✅ |
| **8** | Plugin interface, PluginManager | ✅ |
| **9** | Admin API, minimal Dashboard | ✅ |
| **10** | Docs, seeds, Docker Compose — **0.1.0 release** | ✅ |

Full design and rules in [docs/master-prompt.md](docs/master-prompt.md) (Spanish).

## Structure

```
src/
  config/ConfigService.ts        # Centralized config (env + Zod)
  core/
    logger.ts                    # Pino with secret redaction
    errors/index.ts              # Domain errors (AppError, NotFound, 401/403/429/5xx)
  auth-drivers/                  # Interface + Registry + 6 swappable drivers
  gateway/
    HttpGateway.ts               # auth → policy → route → credential → driver → upstream → audit
    WebSocketGateway.ts          # Driver handshake + transparent tunnel
    RouteResolver.ts             # Alias or slug + x-llavero-env
    UpstreamUrlBuilder.ts        # SSRF guard (origin = registered baseUrl)
    HeaderSanitizer.ts           # Drop hop-by-hop, auth, cookie, host
    UpstreamClient.ts            # Interface (+ UndiciUpstreamClient, no redirects)
  services/                      # ServiceManager, EnvironmentManager, AliasManager
  credentials/                   # CredentialManager + EncryptionProvider (AES-GCM)
  clients/                       # ClientManager, TokenManager (llv_*)
  policies/PolicyEngine.ts       # deny-by-default, '*' and prefixes
  plugins/                       # PluginManager + RateLimitPlugin
  audit/AuditService.ts          # Per-request metadata; never secrets
  admin/                         # Admin REST API + SSR Dashboard (same manager layer)
  database/                      # DatabaseProvider, schema, repositories, migrations
  bootstrap.ts                   # AppContainer (manual DI)
  app.ts / server.ts
scripts/seed-examples.ts         # Example seeds (npm run seed)
sdk/                             # Client SDK (LlaveroClient)
cli/                             # CLI (Commander + SDK)
examples/client-demo/            # Gateway consumption demo
tests/                           # Vitest (79 tests)
```

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Dev with watch (tsx) |
| `npm run build` | Compile to `dist/` + copy SQL migrations |
| `npm start` | Run `dist/server.js` |
| `npm test` | Vitest (79 tests) |
| `npm run typecheck` | TypeScript, no emit |
| `npm run db:generate` | Generate migration after schema changes |
| `npm run seed` | Example seeds (idempotent) |

## Health checks

```bash
curl localhost:3000/health   # {"status":"ok"} — process alive
curl localhost:3000/ready    # checks: database, masterKey, core → 200 or 503
```

## License

MIT
