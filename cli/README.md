# llavero-cli

Llavero CLI. Uses `llavero-sdk` internally.

**English** | [Español](README.es.md)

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

## Commands

```bash
# Services
node cli.mjs services list
node cli.mjs services create --name OpenAI --slug openai --base-url https://api.openai.com --driver bearer

# Environments
node cli.mjs environments create --service <id> --name dev
node cli.mjs environments list <serviceId>
node cli.mjs environments attach <envId> <credentialId>

# Credentials (encrypted; never shown)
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
