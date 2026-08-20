<p align="center">
  <img src="../images/logo.png" alt="Llavero Logo" height="80"/>
  &nbsp;&nbsp;
  <img src="../images/storitime.png" alt="by Storitime" height="40"/>
</p>

# llavero-cli

Llavero CLI. Uses `llavero-sdk` internally.

**English** | [Español](README.es.md)

> 📚 **Documentation**: [Main README](../README.md) · [SDK](../sdk/README.md) · [Tutorial](../docs/TUTORIAL.md) · [Examples](../examples/client-demo/README.md)

## Install

```bash
cd cli && npm install
node cli.mjs --help          # or: npm link && llavero --help
```

## Configuration (first step)

```bash
node cli.mjs config
# → asks for the Llavero URL and admin key
# → verifies connectivity and saves to ~/.llavero/config.json
```

Config priority: flags/env (`LLAVERO_URL`, `LLAVERO_ADMIN_KEY`, `LLAVERO_TOKEN`)
> `~/.llavero/config.json` > `http://localhost:3000`.

---

## Interactive prompts

All commands that require parameters work in **two ways**:

1. **Passing flags directly** (script / CI mode):
   ```bash
   node cli.mjs services create --name OpenAI --slug openai --base-url https://api.openai.com --driver bearer
   ```

2. **Without flags** — the CLI guides you by asking for each missing value interactively:
   ```bash
   node cli.mjs services create
   # 📦 Crear servicio — completa los datos faltantes:
   #   → Nombre del servicio (--name): OpenAI
   #   → Slug del servicio (--slug): openai
   #   → URL base del upstream (--base-url): https://api.openai.com
   #   → Auth driver (--driver): bearer
   #   → Driver config JSON (--driver-config, opcional, Enter para omitir):
   ```

   **Required** fields are re-prompted until a value is entered.  
   **Optional** fields can be skipped by pressing `Enter`.

---

## Commands

```bash
# Services
node cli.mjs services list
node cli.mjs services create --name OpenAI --slug openai --base-url https://api.openai.com --driver bearer
node cli.mjs services get <id>

# Environments
node cli.mjs environments create --service <id> --name dev
node cli.mjs environments list <serviceId>
node cli.mjs environments attach <envId> <credentialId>

# Credentials (encrypted; never shown again)
node cli.mjs credentials create --service <id> --name primary --secret '{"token":"sk-..."}'
node cli.mjs credentials list <serviceId>

# Aliases
node cli.mjs aliases list
node cli.mjs aliases create --name openai-current --service <sid> --environment <eid>
node cli.mjs aliases retarget openai-current --service <sid> --environment <eid>

# Clients and llv_* tokens
node cli.mjs clients list
node cli.mjs clients create --name my-app
node cli.mjs clients token --client <id> --env dev   # shown ONCE
node cli.mjs clients tokens <id>
node cli.mjs clients revoke <tokenId>

# Policies
node cli.mjs policies list
node cli.mjs policies upsert --client <cid> --service <sid> \
  --environments dev,staging --methods GET,POST --paths '/v1/*'

# Ops
node cli.mjs audit --limit 20
node cli.mjs drivers list && node cli.mjs drivers disable basic
node cli.mjs plugins list && node cli.mjs plugins disable rate-limit

# Execute through the gateway
node cli.mjs call openai /v1/models --env dev --token llv_dev_...
node cli.mjs call apikey-demo /headers --env dev --method GET
```

`call` streams the response body to **stdout** (status goes to stderr),
so it can be piped: `node cli.mjs call openai /v1/responses ... > output.json`.

---

## `seed` command — bulk provisioning from JSON

The `seed` command reads a JSON file and creates in one shot:
services, credentials, environments, clients, tokens, policies and aliases.
When done it prints a JSON summary with all the generated IDs and tokens.

```bash
# Using the default file (seed.json in the current directory)
node cli.mjs seed

# Specifying a file
node cli.mjs seed --file my-project.seed.json

# Preview what would happen without executing anything (dry-run)
node cli.mjs seed --file my-project.seed.json --dry-run
```

### Seed JSON file structure

```json
{
  "services": [...],
  "clients":  [...],
  "policies": [...],
  "aliases":  [...]
}
```

All sections are **optional**. Include only the ones you need.

#### `services`

Each service can include nested `credentials` and `environments`.
If an environment references a credential name, it is automatically attached.

```json
{
  "services": [
    {
      "name":       "OpenAI",
      "slug":       "openai",
      "baseUrl":    "https://api.openai.com",
      "authDriver": "bearer",
      "driverConfig": null,
      "credentials": [
        {
          "name":   "primary",
          "secret": { "token": "sk-YOUR-REAL-KEY" }
        }
      ],
      "environments": [
        { "name": "dev",        "credential": "primary" },
        { "name": "staging",    "credential": "primary" },
        { "name": "production", "credential": "primary" }
      ]
    }
  ]
}
```

| Field | Type | Description |
|---|---|---|
| `name` | string | Human-readable service name |
| `slug` | string | Unique identifier used in gateway URLs |
| `baseUrl` | string | Upstream base URL |
| `authDriver` | string | `bearer`, `oauth2`, `aws-sigv4`, `api-key`, `basic`, `cookie` |
| `driverConfig` | object\|null | Extra driver configuration (optional) |
| `credentials[].name` | string | Credential name |
| `credentials[].secret` | object | Plain-text secret (encrypted on save) |
| `environments[].name` | string | Environment name (`dev`, `staging`, `production`, etc.) |
| `environments[].credential` | string | Name of a credential from the same service to attach |

#### `clients`

```json
{
  "clients": [
    {
      "name":        "my-backend",
      "description": "Main application backend",
      "tokens": [
        { "env": "dev" },
        { "env": "production" }
      ]
    }
  ]
}
```

| Field | Type | Description |
|---|---|---|
| `name` | string | Client name |
| `description` | string | Description (optional) |
| `tokens[].env` | string | Environment for which the token is generated (`dev` by default) |

> ⚠️ `llv_*` tokens are shown **only once** in the output summary.
> Copy them immediately.

#### `policies`

You can reference services by `slug` and clients by `name`; the seed resolves IDs automatically.

```json
{
  "policies": [
    {
      "client":       "my-backend",
      "service":      "openai",
      "environments": ["dev", "production"],
      "methods":      ["POST"],
      "paths":        ["/v1/*"]
    }
  ]
}
```

| Field | Type | Description |
|---|---|---|
| `client` | string | Client name (resolved to ID automatically) |
| `service` | string | Service slug or ID |
| `environments` | string[] | Allowed environments |
| `methods` | string[] | HTTP methods (`GET`, `POST`, `*`, etc.) |
| `paths` | string[] | Allowed paths (`/v1/*`, `/*`, etc.) |

> You can also pass `environments` / `methods` / `paths` as a CSV string: `"dev,staging"`.

#### `aliases`

```json
{
  "aliases": [
    {
      "name":            "openai-current",
      "serviceSlug":     "openai",
      "environmentName": "production"
    }
  ]
}
```

| Field | Type | Description |
|---|---|---|
| `name` | string | Alias name (used in the gateway path) |
| `serviceSlug` | string | Service slug (resolved to ID automatically) |
| `environmentName` | string | Environment name (resolved to ID automatically) |
| `serviceId` | string | Direct service ID (alternative to `serviceSlug`) |
| `environmentId` | string | Direct environment ID (alternative to `environmentName`) |

---

### Seed output summary

When done, the command prints a JSON with all created information:

```json
{
  "services":     [ { "id": "svc_...", "name": "OpenAI", ... } ],
  "environments": [ { "id": "env_...", "serviceSlug": "openai", "name": "dev" } ],
  "credentials":  [ { "id": "crd_...", "serviceSlug": "openai", "name": "primary" } ],
  "clients":      [ { "id": "cli_...", "name": "my-backend" } ],
  "tokens":       [ { "clientName": "my-backend", "env": "dev", "token": "llv_dev_..." } ],
  "policies":     [ { ... } ],
  "aliases":      [ { "id": "ali_...", "name": "openai-current" } ]
}
```

Redirect output to a file to keep the tokens:

```bash
node cli.mjs seed --file my-project.seed.json > result.json 2>&1
```

---

### Included example file

`cli/seed.example.json` contains a ready-to-use seed for
**OpenAI, Stripe, MercadoPago, Google APIs and Amazon S3**.

Quick steps:

```bash
# 1. Copy the example
cp cli/seed.example.json cli/seed.json

# 2. Edit seed.json and replace every REEMPLAZA-CON-TU-SECRET with your real keys

# 3. Dry-run to verify
node cli/cli.mjs seed --dry-run

# 4. Run the seed
node cli/cli.mjs seed

# 5. Save the output (it contains the llv_* tokens ⚠️)
node cli/cli.mjs seed > result.json
```

---

### Minimal example (OpenAI + one client only)

```json
{
  "services": [
    {
      "name": "OpenAI",
      "slug": "openai",
      "baseUrl": "https://api.openai.com",
      "authDriver": "bearer",
      "credentials": [
        { "name": "primary", "secret": { "token": "sk-my-real-key" } }
      ],
      "environments": [
        { "name": "dev", "credential": "primary" }
      ]
    }
  ],
  "clients": [
    {
      "name": "my-app",
      "tokens": [{ "env": "dev" }]
    }
  ],
  "policies": [
    {
      "client":       "my-app",
      "service":      "openai",
      "environments": ["dev"],
      "methods":      ["POST"],
      "paths":        ["/v1/*"]
    }
  ]
}
```
