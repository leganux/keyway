<p align="center">
  <img src="images/portada-es.png" alt="Llavero" width="100%"/>
</p>

<p align="center">

  &nbsp;&nbsp;
  <img src="images/storitime.png" alt="by Storitime" />
</p>


  <img src="images/logo.png" alt="Llavero Logo" height="80"/>
  
# Llavero

**Credential-Aware Reverse Proxy / Secret Injection Gateway** en Node.js + TypeScript.

[English](README.md) | **Español**

> 🚀 **¿Nuevo por aquí?** Sigue el tutorial paso a paso (for dummies): [docs/TUTORIAL.es.md](docs/TUTORIAL.es.md)

## El problema

Tus aplicaciones necesitan llamar APIs de terceros (OpenAI, Stripe, AWS...), lo que implica
**repartir credenciales reales** por repositorios, variables de entorno y servicios.
Rotar una clave implica tocar todo; auditar quién la usa es imposible; filtrarla es un desastre.

## La solución

Las aplicaciones llaman a **Llavero** con un token interno (`llv_*`).
Llavero autentica al consumidor, verifica permisos, **descifra la credencial real en memoria**,
firma/modifica el request con un **driver de autenticación** y lo reenvía al proveedor.
**El secreto real nunca sale de Llavero**: ni en responses, ni en logs, ni en la API.

```
Application
    │  Authorization: Bearer llv_dev_xxx
    ▼
Llavero ── valida token ── policy (deny by default) ── resuelve service/environment
    │── descifra credential (AES-256-GCM) ── auth driver (bearer/oauth2/aws-sigv4...)
    ▼
External API          (el secreto real solo viaja al hostname registrado)
```

## Características

- **Reverse proxy con streaming nativo** (SSE, NDJSON, uploads/downloads sin bufferizar).
- **WebSocket proxy** transparente (handshake autenticado por driver + túnel bidireccional).
- **6 auth drivers intercambiables**: `bearer`, `api-key`, `basic`, `cookie`, `oauth2` (refresh flow con cache), `aws-sigv4` — activables/desactivables en caliente.
- **Credenciales cifradas** AES-256-GCM; master key solo en memoria (`LLAVERO_MASTER_KEY`).
- **Tokens internos** `llv_<env>_*` — SHA-256 solo en DB; se muestran una sola vez.
- **Policies deny-by-default** por client/service/environment/method/path.
- **Environments y aliases**: `openai-current` puede reapuntar de staging a producción sin tocar clientes.
- **Plugins** (hooks before/after/onError) con `RateLimitPlugin` de ejemplo.
- **Auditoría** de cada request (client, service, env, método, path, status, latencia).
- **Seguridad**: guard SSRF, sin redirect-following, header sanitization, redaction de logs.
- **Admin API + Dashboard SSR** para operar sin tocar la base de datos.

## Stack

Node.js 24+ · TypeScript · Fastify · SQLite (better-sqlite3) · Drizzle ORM · node:crypto · Undici · Pino · Zod · ws · Docker

## Quickstart (local)

Requisitos: Node.js 22+ (24 recomendado).

```bash
npm install

# 1. Master key (obligatoria en producción; en dev se genera una efímera)
export LLAVERO_MASTER_KEY=$(openssl rand -hex 32)

npm run dev    # http://localhost:3000
```

### 2. Provisionar (Admin API)

```bash
ADMIN=localhost:3000/admin

# Service (upstream)
curl -s -X POST $ADMIN/services -H 'content-type: application/json' -d '{
  "name": "OpenAI", "slug": "openai",
  "baseUrl": "https://api.openai.com", "authDriver": "bearer"
}'
# → guarda el "id" devuelto

# Environment
curl -s -X POST $ADMIN/environments -H 'content-type: application/json' \
  -d '{"serviceId":"<service-id>","name":"staging"}'
# → guarda el "id" del environment

# Credential (se cifra automáticamente; nunca vuelve a mostrarse)
curl -s -X POST $ADMIN/credentials -H 'content-type: application/json' \
  -d '{"serviceId":"<service-id>","name":"primary","secret":{"token":"sk-real-de-openai"}}'
# → guarda el "id" de la credential
```

Asigna la credential al environment desde el dashboard (`/dashboard/services/<id>`),
el CLI (`llavero environments attach`) o la API (`POST /admin/environments/:id/credential`).

```bash
# Client (tu aplicación consumidora)
curl -s -X POST $ADMIN/clients -H 'content-type: application/json' -d '{"name":"mi-backend"}'

# Token interno — SE MUESTRA UNA SOLA VEZ
curl -s -X POST $ADMIN/clients/<client-id>/tokens -H 'content-type: application/json' \
  -d '{"environment":"stg"}'
# → {"token":"llv_stg_...", ...}  guárdalo

# Policy (sin policy explícita TODO se rechaza: deny by default)
curl -s -X POST $ADMIN/policies -H 'content-type: application/json' -d '{
  "clientId":"<client-id>", "serviceId":"<service-id>",
  "environments":["staging"], "methods":["POST"], "paths":["/v1/*"]
}'
```

### 3. Primer request por el gateway

```bash
curl -X POST localhost:3000/gateway/openai/v1/responses \
  -H 'Authorization: Bearer llv_stg_...' \
  -H 'x-llavero-env: staging' \
  -H 'content-type: application/json' \
  -d '{"model":"gpt-5","input":"hola"}'
```

Llavero lo convierte en `https://api.openai.com/v1/responses` con
`Authorization: Bearer sk-real-de-openai` — tu app jamás conoce esa clave.

> Alternativa al header: crea un **alias** (`openai-current` → openai/staging) y llama
> `/gateway/openai-current/v1/responses` sin `x-llavero-env`.

## Docker

```bash
export LLAVERO_MASTER_KEY=$(openssl rand -hex 32)
export LLAVERO_ADMIN_KEY=$(openssl rand -hex 24)   # habilita /admin y /dashboard en prod
docker compose up -d
```

SQLite persiste en el volumen `llavero-data` (`/data/llavero.sqlite`).
Las migraciones se aplican automáticamente al arrancar.

## Dashboard

`http://localhost:3000/dashboard` — SSR mínimo sobre los mismos managers que la API:
Services (alta, environments, credentials), Aliases (crear/reapuntar), Clients (tokens),
Policies, Audit.

**Acceso al dashboard**: login con la `LLAVERO_ADMIN_KEY` **o un token `llv_*` de un client
marcado como admin** (`isAdmin`). Al entrar se establece una cookie `HttpOnly` (la credencial
nunca viaja en la URL). Un token de client no-admin se rechaza. En producción sin
`LLAVERO_ADMIN_KEY` todo el control plane responde 503.

## SDK + CLI

- **[sdk/](sdk/README.es.md)**: `LlaveroClient` para operar todo el control plane (Admin API)
  y ejecutar por el gateway. Cero dependencias.
- **[cli/](cli/README.es.md)**: CLI con Commander sobre el SDK. `llavero config` (guarda
  url + admin key en `~/.llavero/config.json`), comandos `services|environments|
  credentials|aliases|clients|policies|audit|drivers|plugins` y `call` (gateway, streaming a stdout).

```bash
cd cli && npm install
node cli.mjs config
node cli.mjs call openai /v1/models --env dev --token llv_dev_...
```

## Demo de cliente (examples/client-demo)

Mini-proyecto de ejemplo que consume el gateway con un token `llv_*`
(cero dependencias, `fetch` nativo):

```bash
cd examples/client-demo
npm run provision        # crea services/clients/policies/token vía Admin API
npm run demo:openai      # OpenAI (bearer)
npm run demo:mercadopago # MercadoPago (bearer)
npm run demo:google      # Firebase/Identity Toolkit + userinfo (oauth2)
npm run demo:stripe      # Stripe (bearer)
npm run demo:aws-s3      # PUT/GET object firmado (aws-sigv4)
npm run demo:api-key     # httpbin refleja el header inyectado (api-key)
```

Ver [examples/client-demo/README.es.md](examples/client-demo/README.es.md).

## Configuración

| Variable | Descripción | Default |
|----------|-------------|---------|
| `LLAVERO_MASTER_KEY` | Clave AES-256-GCM, 64 hex (`openssl rand -hex 32`). Nunca se persiste | efímera en dev/test, **requerida en prod** |
| `LLAVERO_ADMIN_KEY` | Clave de Admin API/Dashboard (mín. 16). Vacía → abierto en dev/test, 503 en prod | — |
| `LLAVERO_PORT` | Puerto HTTP | `3000` |
| `LLAVERO_HOST` | Host de escucha | `0.0.0.0` |
| `DATABASE_URL` | Ruta SQLite (`:memory:` para tests) | `./data/llavero.sqlite` |
| `LOG_LEVEL` | Nivel Pino | `info` |
| `NODE_ENV` | `development` \| `test` \| `production` | `development` |

## Credenciales por driver (campo `secret`)

| Driver | `authDriver` | secret |
|--------|--------------|--------|
| Bearer | `bearer` | `{ "token": "sk-..." }` |
| API Key | `api-key` | `{ "apiKey": "..." }` + driverConfig `{ "location": "header\|query", "name": "X-API-Key" }` |
| Basic | `basic` | `{ "username": "...", "password": "..." }` |
| Cookie | `cookie` | `{ "cookie": "session=..." }` |
| OAuth2 | `oauth2` | `{ "clientId", "clientSecret", "refreshToken", "tokenEndpoint" }` |
| AWS SigV4 | `aws-sigv4` | `{ "accessKeyId", "secretAccessKey", "region", "service" }` |

## Seeds de ejemplo

```bash
npm run seed   # crea openai, stripe, mercadopago, google (oauth2) y aws-s3
               # con environments dev/staging/production y credentials PLACEHOLDER
               # (idempotente; reemplaza los placeholders con secrets reales)
```

## Seguridad (invariantes)

- Cifrado en reposo (AES-256-GCM) y master key solo en memoria.
- Tokens internos como hash SHA-256; nunca en claro.
- Upstream allowlist: la URL destino SIEMPRE deriva de `service.baseUrl`; paths que apuntan a otro origin → 400.
- Redirect-following desactivado: un 3xx se devuelve al cliente sin seguirse (la credencial no viaja a otro hostname).
- Deny-by-default en policies.
- **Auth del control plane**: login del dashboard (admin key o token `llv_*` de client admin) con cookie `HttpOnly`; Admin API con header `x-llavero-admin-key`. Ninguna credencial en URLs.
- Redaction de `authorization`, `cookie`, `set-cookie`, `x-api-key`, `*_secret`, `*_token`, `password` en todos los logs.
- Ningún endpoint devuelve material de credenciales (solo metadata).

## Estado del proyecto

| Fase | Contenido | Estado |
|------|-----------|--------|
| **1** | Bootstrap: TypeScript, Fastify, Drizzle, SQLite, Pino, Zod, Vitest, Docker, `/health` `/ready`, migrations | ✅ |
| **2** | Services, Environments, Credentials, AES-256-GCM, Repositories | ✅ |
| **3** | Clients, tokens `llv_*`, Policy Engine | ✅ |
| **4** | AuthDriver interface, Registry, Bearer/ApiKey/Basic | ✅ |
| **5** | HTTP Gateway, Route Resolver, Header Sanitizer, Upstream Client, Streaming | ✅ |
| **6** | WebSocket proxy | ✅ |
| **7** | Cookie/OAuth2/AWS SigV4 drivers | ✅ |
| **8** | Plugin interface, PluginManager | ✅ |
| **9** | Admin API, Dashboard mínimo | ✅ |
| **10** | Documentación, seeds, Docker Compose — **release 0.1.0** | ✅ |

Diseño y reglas completas en [docs/master-prompt.md](docs/master-prompt.md) (español).

## Estructura

```
src/
  config/ConfigService.ts        # Configuración centralizada (env + Zod)
  core/
    logger.ts                    # Pino con redaction de secretos
    errors/index.ts              # Errores de dominio (AppError, NotFound, 401/403/429/5xx)
  auth-drivers/                  # Interfaz + Registry + 6 drivers intercambiables
  gateway/
    HttpGateway.ts               # auth → policy → route → credential → driver → upstream → audit
    WebSocketGateway.ts          # Handshake con driver + túnel transparente
    RouteResolver.ts             # Alias o slug + x-llavero-env
    UpstreamUrlBuilder.ts        # Guard SSRF (origin = baseUrl registrado)
    HeaderSanitizer.ts           # Drop hop-by-hop, auth, cookie, host
    UpstreamClient.ts            # Interfaz (+ UndiciUpstreamClient sin redirects)
  services/                      # ServiceManager, EnvironmentManager, AliasManager
  credentials/                   # CredentialManager + EncryptionProvider (AES-GCM)
  clients/                       # ClientManager, TokenManager (llv_*)
  policies/PolicyEngine.ts       # deny-by-default, '*' y prefijos
  plugins/                       # PluginManager + RateLimitPlugin
  audit/AuditService.ts          # Metadatos por request; jamás secretos
  admin/                         # Admin API REST + Dashboard SSR (misma capa de managers)
  database/                      # DatabaseProvider, schema, repositories, migrations
  bootstrap.ts                   # AppContainer (DI manual)
  app.ts / server.ts
scripts/seed-examples.ts         # Seeds de ejemplo (npm run seed)
sdk/                             # SDK de cliente (LlaveroClient)
cli/                             # CLI (Commander + SDK)
examples/client-demo/            # Demo de consumo del gateway
tests/                           # Vitest (79 tests)
```

## Scripts

| Comando | Descripción |
|---------|-------------|
| `npm run dev` | Desarrollo con watch (tsx) |
| `npm run build` | Compila a `dist/` y copia migraciones SQL |
| `npm start` | Ejecuta `dist/server.js` |
| `npm test` | Vitest (79 tests) |
| `npm run typecheck` | TypeScript sin emitir |
| `npm run db:generate` | Genera migración tras cambiar el schema |
| `npm run seed` | Seeds de ejemplo (idempotente) |

## Health checks

```bash
curl localhost:3000/health   # {"status":"ok"} — proceso vivo
curl localhost:3000/ready    # checks: database, masterKey, core → 200 o 503
```

## Licencia

MIT
