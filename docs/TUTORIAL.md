<p align="center">
  <img src="../images/logo.png" alt="Llavero Logo" height="80"/>
  &nbsp;&nbsp;
  <img src="../images/storitime.png" alt="by Storitime" height="40"/>
</p>

# Llavero Tutorial — step by step (for dummies)

**English** | [Español](TUTORIAL.es.md)

> 📚 **More docs**: [Main README](../README.md) · [SDK](../sdk/README.md) · [CLI](../cli/README.md) · [Examples](../examples/client-demo/README.md)

This guide takes you from **zero to your first request** through Llavero, no prior knowledge needed.
Example used: **OpenAI**, but the same applies to Stripe, MercadoPago, AWS S3, etc.

---

## 0. What are you building?

```
Your app ──(llv_dev_xxx)──▶ Llavero ──(sk-real-openai)──▶ api.openai.com
```

- Llavero stores the REAL OpenAI key **encrypted**.
- Your app only knows a Llavero `llv_*` token.
- No real secret ever appears in your code, repos, or logs.

## 1. Requirements

Pick one option:

| Option | You need |
|---|---|
| **A. Local** | Node.js 22+ (check with `node --version`) |
| **B. Docker** | Docker + Docker Compose |

## 2. Install and start

### Option A — Local

```bash
git clone <this-repo> && cd keyway
npm install

# 1) Generate your master key (save it; you'll ALWAYS need the same one)
export LLAVERO_MASTER_KEY=$(openssl rand -hex 32)
echo $LLAVERO_MASTER_KEY    # ← write this down in your password manager

# 2) (Recommended) Key to enter the dashboard
export LLAVERO_ADMIN_KEY=$(openssl rand -hex 16)
echo $LLAVERO_ADMIN_KEY     # ← write this down too

# 3) Start
npm run dev
```

### Option B — Docker

```bash
export LLAVERO_MASTER_KEY=$(openssl rand -hex 32)
export LLAVERO_ADMIN_KEY=$(openssl rand -hex 16)
docker compose up -d
```

> ⚠️ **Important**: if you change `LLAVERO_MASTER_KEY`, already-encrypted credentials
> CANNOT be decrypted (`unable to authenticate data` error). Keep it safe and always use the same one.

## 3. Check it's alive

```bash
curl http://localhost:3000/health   # → {"status":"ok"}
curl http://localhost:3000/ready    # → {"status":"ready",...}
```

## 4. Concepts in 30 seconds

| Concept | What it is | Example |
|---|---|---|
| **Service** | An external API | OpenAI (`https://api.openai.com`) |
| **Environment** | A service environment | `dev`, `staging`, `production` |
| **Credential** | The real secret, **encrypted** | OpenAI's `sk-...` |
| **Client** | Who consumes (your app/you) | `my-backend` |
| **`llv_*` token** | The "key" your app uses | `llv_dev_abc123...` |
| **Policy** | What each client can do | "my-backend can POST /v1/* in dev" |
| **Alias** | Name pointing to service+env | `openai-current` → openai/staging |

## 5. Step by step: OpenAI working

Two paths: **Dashboard** (browser, easier) or **CLI** (terminal). Both shown.

### Path A — Dashboard (the easy one)

1. Open `http://localhost:3000/dashboard` → it will ask for login.
2. Log in with your `LLAVERO_ADMIN_KEY`.
3. **Services → New service**:
   - Name: `OpenAI` · Slug: `openai` · Base URL: `https://api.openai.com` · Driver: `bearer` → **Create**
4. Enter the service → **New environment**: name `dev` → **Create**
5. Same page → **New credential**:
   - Name: `primary`
   - Secret (JSON): `{"token": "sk-YOUR-REAL-OPENAI-KEY"}` → **Create**
   - (It disappears: already encrypted. It's never shown again.)
6. In the **Environments** table → choose `primary v1` → **Attach**
7. **Clients → New client**: name `my-app` → **Create**
8. On the `my-app` card → **New token**: environment `dev` → **Generate**
9. **⚠️ COPY THE TOKEN NOW** (`llv_dev_...`) — it's shown **only once**.
10. **Policies → New policy**:
    - Client: `my-app` · Service: `openai`
    - Environments: `dev` · Methods: `POST` · Paths: `/v1/*` → **Save**

### Path B — CLI

```bash
cd cli && npm install
node cli.mjs config        # URL + admin key (once)

# Service + environment + credential
node cli.mjs services create --name OpenAI --slug openai \
  --base-url https://api.openai.com --driver bearer
node cli.mjs environments create --service <SERVICE_ID> --name dev
node cli.mjs credentials create --service <SERVICE_ID> --name primary \
  --secret '{"token":"sk-YOUR-REAL-KEY"}'
node cli.mjs environments attach <ENV_ID> <CRED_ID>

# Client + token + policy
node cli.mjs clients create --name my-app
node cli.mjs clients token --client <CLIENT_ID> --env dev   # ⚠️ copy the llv_dev_...
node cli.mjs policies upsert --client <CLIENT_ID> --service <SERVICE_ID> \
  --environments dev --methods POST --paths '/v1/*'
```

> Get the `<..._ID>`s from each response, or with `services list` / `clients list`.

## 6. Your first request 🎉

```bash
curl -X POST http://localhost:3000/gateway/openai/v1/models \
  -H 'Authorization: Bearer llv_dev_YOUR-TOKEN' \
  -H 'x-llavero-env: dev'
```

Or with the CLI (shorter):

```bash
node cli.mjs call openai /v1/models --env dev --token llv_dev_YOUR-TOKEN
```

**What happened inside**: Llavero validated your token → checked the policy → found `openai/dev`
→ decrypted `sk-real` in memory → the `bearer` driver set `Authorization: Bearer sk-real`
→ called `api.openai.com` → returned the response. Your llv_* token never hit the internet,
and `sk-real` never reached your app.

## 7. Token to ENTER the dashboard (admin)

The dashboard also accepts `llv_*` tokens, but **only from admin clients**:

1. **Clients → New client**: name `my-admin`, check ☑ **is admin** → Create
2. Generate a token for `my-admin` (same as before).
3. At `/dashboard/login` enter that `llv_*` as the password.

> A NORMAL client's token does NOT open the dashboard (403). On purpose: consumer
> apps must not be able to administer Llavero.

## 8. Rotate a credential without touching your app

1. Services → OpenAI → **New credential** `primary` with the new key → becomes `v2`.
2. In **Environments** attach `primary v2`.
3. Done: your app keeps using the same `llv_*` and path. The new secret is used instantly.

## 9. Aliases: switch staging ↔ production without touching your app

1. Create the `staging` and `production` environments (with their credentials).
2. **Aliases → New alias**: `openai-current` → `openai / staging`.
3. Your app always calls `/gateway/openai-current/v1/...` (no `x-llavero-env` header).
4. Deploy day: **Aliases → Retarget** → `openai / production`. Zero app changes.

## 10. Common errors (and their cause)

| Status | Means | Fix |
|---|---|---|
| `401 INVALID_CLIENT_TOKEN` | bad, revoked, or expired llv_* token | check the token; create a new one |
| `403 POLICY_DENIED` | policy doesn't cover env/method/path | adjust the policy (`*` = all) |
| `400 BAD_REQUEST` | missing `x-llavero-env` (or env doesn't exist) | use the header or an alias |
| `400 origin mismatch` | path tries to escape the registered host | normal: SSRF blocked |
| `503 DRIVER_UNAVAILABLE` | driver is disabled | `llavero drivers enable bearer` |
| `429 RATE_LIMITED` | rate-limit plugin cut you off | `llavero plugins disable rate-limit` |
| `502 UPSTREAM_ERROR` | provider failed/down | check audit: `llavero audit` |
| decrypt: `unable to authenticate data` | you changed `LLAVERO_MASTER_KEY` | go back to the original master key |

## 11. Secret examples per provider

| Provider | driver | secret (JSON) |
|---|---|---|
| OpenAI / Stripe / MercadoPago | `bearer` | `{"token":"sk-..."}` |
| Google / Firebase | `oauth2` | `{"clientId":"...","clientSecret":"...","refreshToken":"...","tokenEndpoint":"https://oauth2.googleapis.com/token"}` |
| AWS S3 | `aws-sigv4` | `{"accessKeyId":"...","secretAccessKey":"...","region":"us-east-1","service":"s3"}` |
| Header API key | `api-key` | `{"apiKey":"..."}` + driverConfig `{"location":"header","name":"X-API-Key"}` |

> Ready-to-try demo: `cd examples/client-demo && npm run provision` then `npm run demo:openai`.

That's it! You now operate Llavero end to end.
