<p align="center">
  <img src="../images/logo.png" alt="Llavero Logo" height="80"/>
  &nbsp;&nbsp;
  <img src="../images/storitime.png" alt="by Storitime" height="40"/>
</p>

# llavero-cli

[English](README.md) | **Español**

CLI de Llavero. Usa `llavero-sdk` internamente.

> 📚 **Documentación**: [README principal](../README.es.md) · [SDK](../sdk/README.es.md) · [Tutorial](../docs/TUTORIAL.es.md) · [Ejemplos](../examples/client-demo/README.es.md)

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

---

## Prompts interactivos

Todos los comandos que requieren parámetros funcionan de **dos formas**:

1. **Pasando los flags directamente** (modo script / CI):
   ```bash
   node cli.mjs services create --name OpenAI --slug openai --base-url https://api.openai.com --driver bearer
   ```

2. **Sin flags** — el CLI te guía solicitando cada dato de forma interactiva:
   ```bash
   node cli.mjs services create
   # 📦 Crear servicio — completa los datos faltantes:
   #   → Nombre del servicio (--name): OpenAI
   #   → Slug del servicio (--slug): openai
   #   → URL base del upstream (--base-url): https://api.openai.com
   #   → Auth driver (--driver): bearer
   #   → Driver config JSON (--driver-config, opcional, Enter para omitir):
   ```

   Los campos **obligatorios** se repiten hasta que ingreses un valor.  
   Los campos **opcionales** se pueden omitir presionando `Enter`.

---

## Comandos

```bash
# Services
node cli.mjs services list
node cli.mjs services create --name OpenAI --slug openai --base-url https://api.openai.com --driver bearer
node cli.mjs services get <id>

# Environments
node cli.mjs environments create --service <id> --name dev
node cli.mjs environments list <serviceId>
node cli.mjs environments attach <envId> <credentialId>

# Credentials (se cifran; jamás se vuelven a mostrar)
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

---

## Comando `seed` — aprovisionamiento masivo desde JSON

El comando `seed` lee un archivo JSON y crea de una sola vez:
servicios, credentials, environments, clients, tokens, policies y aliases.
Al finalizar imprime un resumen JSON con todos los IDs y tokens generados.

```bash
# Usando el archivo por defecto (seed.json en el directorio actual)
node cli.mjs seed

# Especificando un archivo
node cli.mjs seed --file mi-proyecto.seed.json

# Ver qué haría sin ejecutar nada (dry-run)
node cli.mjs seed --file mi-proyecto.seed.json --dry-run
```

### Estructura del archivo JSON de seed

```json
{
  "services": [...],
  "clients":  [...],
  "policies": [...],
  "aliases":  [...]
}
```

Todas las secciones son **opcionales**. Puedes incluir sólo las que necesites.

#### `services`

Cada servicio puede incluir sus propias `credentials` y `environments` anidados.
Si un environment referencia el nombre de una credential, se le adjunta automáticamente.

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
          "secret": { "token": "sk-TU-CLAVE-REAL" }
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

| Campo | Tipo | Descripción |
|---|---|---|
| `name` | string | Nombre legible del servicio |
| `slug` | string | Identificador único para URLs del gateway |
| `baseUrl` | string | URL base del upstream |
| `authDriver` | string | `bearer`, `oauth2`, `aws-sigv4`, `api-key`, `basic`, `cookie` |
| `driverConfig` | object\|null | Configuración extra del driver (opcional) |
| `credentials[].name` | string | Nombre de la credential |
| `credentials[].secret` | object | Secreto en texto plano (se cifra al guardarse) |
| `environments[].name` | string | Nombre del environment (`dev`, `staging`, `production`, etc.) |
| `environments[].credential` | string | Nombre de una credential del mismo servicio para adjuntar |

#### `clients`

```json
{
  "clients": [
    {
      "name":        "mi-backend",
      "description": "Backend principal de la aplicación",
      "tokens": [
        { "env": "dev" },
        { "env": "production" }
      ]
    }
  ]
}
```

| Campo | Tipo | Descripción |
|---|---|---|
| `name` | string | Nombre del client |
| `description` | string | Descripción (opcional) |
| `tokens[].env` | string | Environment para el que se genera el token (`dev` por defecto) |

> ⚠️ Los tokens `llv_*` se muestran **una sola vez** en el output resumen.
> Guárdalos de inmediato.

#### `policies`

Puedes referenciar servicios por `slug` y clients por `name`; el seed resuelve los IDs automáticamente.

```json
{
  "policies": [
    {
      "client":       "mi-backend",
      "service":      "openai",
      "environments": ["dev", "production"],
      "methods":      ["POST"],
      "paths":        ["/v1/*"]
    }
  ]
}
```

| Campo | Tipo | Descripción |
|---|---|---|
| `client` | string | Nombre del client (resuelto a ID automáticamente) |
| `service` | string | Slug o ID del servicio |
| `environments` | string[] | Environments permitidos |
| `methods` | string[] | Métodos HTTP (`GET`, `POST`, `*`, etc.) |
| `paths` | string[] | Rutas permitidas (`/v1/*`, `/*`, etc.) |

> También se puede pasar `environments` / `methods` / `paths` como string CSV: `"dev,staging"`.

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

| Campo | Tipo | Descripción |
|---|---|---|
| `name` | string | Nombre del alias (se usa en el path del gateway) |
| `serviceSlug` | string | Slug del servicio (resuelto a ID automáticamente) |
| `environmentName` | string | Nombre del environment (resuelto a ID automáticamente) |
| `serviceId` | string | ID directo del servicio (alternativa a `serviceSlug`) |
| `environmentId` | string | ID directo del environment (alternativa a `environmentName`) |

---

### Output resumen del `seed`

Al terminar, el comando imprime un JSON con toda la información creada:

```json
{
  "services":     [ { "id": "svc_...", "name": "OpenAI", ... } ],
  "environments": [ { "id": "env_...", "serviceSlug": "openai", "name": "dev" } ],
  "credentials":  [ { "id": "crd_...", "serviceSlug": "openai", "name": "primary" } ],
  "clients":      [ { "id": "cli_...", "name": "mi-backend" } ],
  "tokens":       [ { "clientName": "mi-backend", "env": "dev", "token": "llv_dev_..." } ],
  "policies":     [ { ... } ],
  "aliases":      [ { "id": "ali_...", "name": "openai-current" } ]
}
```

Puedes redirigir la salida a un archivo para conservar los tokens:

```bash
node cli.mjs seed --file mi-proyecto.seed.json > resultado.json 2>&1
```

---

### Archivo de ejemplo incluido

En `cli/seed.example.json` encontrarás un seed completo listo para usar con
**OpenAI, Stripe, MercadoPago, Google APIs y Amazon S3**.

Pasos rápidos:

```bash
# 1. Copia el ejemplo
cp cli/seed.example.json cli/seed.json

# 2. Edita seed.json y reemplaza los REEMPLAZA-CON-TU-SECRET con tus keys reales

# 3. Haz dry-run para verificar
node cli/cli.mjs seed --dry-run

# 4. Ejecuta el seed
node cli/cli.mjs seed

# 5. Guarda el output (contiene los tokens llv_* ⚠️)
node cli/cli.mjs seed > resultado.json
```

---

### Ejemplo mínimo (solo OpenAI + un cliente)

```json
{
  "services": [
    {
      "name": "OpenAI",
      "slug": "openai",
      "baseUrl": "https://api.openai.com",
      "authDriver": "bearer",
      "credentials": [
        { "name": "primary", "secret": { "token": "sk-mi-clave-real" } }
      ],
      "environments": [
        { "name": "dev", "credential": "primary" }
      ]
    }
  ],
  "clients": [
    {
      "name": "mi-app",
      "tokens": [{ "env": "dev" }]
    }
  ],
  "policies": [
    {
      "client":       "mi-app",
      "service":      "openai",
      "environments": ["dev"],
      "methods":      ["POST"],
      "paths":        ["/v1/*"]
    }
  ]
}
```
