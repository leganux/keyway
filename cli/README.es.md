# llavero-cli

[English](README.md) | **Español**

CLI de Llavero. Usa `llavero-sdk` internamente.

## Instalación

```bash
cd cli && npm install
node cli.mjs --help          # o: npm link && llavero --help
```

## Configuración (primer paso)

```bash
node cli.mjs config
# → pregunta la URL de Llavero y la admin key
# → verifica conectividad y guarda en ~/.llavero/config.json
```

Prioridad de config: flags/env (`LLAVERO_URL`, `LLAVERO_ADMIN_KEY`, `LLAVERO_TOKEN`)
> `~/.llavero/config.json` > `http://localhost:3000`.

## Comandos

```bash
# Services
node cli.mjs services list
node cli.mjs services create --name OpenAI --slug openai --base-url https://api.openai.com --driver bearer

# Environments
node cli.mjs environments create --service <id> --name dev
node cli.mjs environments list <serviceId>
node cli.mjs environments attach <envId> <credentialId>

# Credentials (se cifran; jamás se muestran)
node cli.mjs credentials create --service <id> --name primary --secret '{"token":"sk-..."}'
node cli.mjs credentials list <serviceId>

# Aliases
node cli.mjs aliases list
node cli.mjs aliases create --name openai-current --service <sid> --environment <eid>
node cli.mjs aliases retarget openai-current --service <sid> --environment <eid>

# Clients y tokens llv_*
node cli.mjs clients list
node cli.mjs clients create --name mi-app
node cli.mjs clients token --client <id> --env dev   # se muestra UNA vez
node cli.mjs clients tokens <id>
node cli.mjs clients revoke <tokenId>

# Policies
node cli.mjs policies list
node cli.mjs policies upsert --client <cid> --service <sid> \
  --environments dev,staging --methods GET,POST --paths '/v1/*'

# Operación
node cli.mjs audit --limit 20
node cli.mjs drivers list && node cli.mjs drivers disable basic
node cli.mjs plugins list && node cli.mjs plugins disable rate-limit

# Ejecutar por el gateway
node cli.mjs call openai /v1/models --env dev --token llv_dev_...
node cli.mjs call apikey-demo /headers --env dev --method GET
```

`call` envía el body del response a **stdout en streaming** (status va a stderr),
así se puede encadenar: `node cli.mjs call openai /v1/responses ... > salida.json`.
