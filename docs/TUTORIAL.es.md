<p align="center">
  <img src="../images/logo.png" alt="Llavero Logo" height="80"/>
  &nbsp;&nbsp;
  <img src="../images/storitime.png" alt="by Storitime" height="40"/>
</p>

# Tutorial de Llavero — paso a paso (for dummies)

[English](TUTORIAL.md) | **Español**

> 📚 **Más documentación**: [README principal](../README.es.md) · [SDK](../sdk/README.es.md) · [CLI](../cli/README.es.md) · [Ejemplos](../examples/client-demo/README.es.md)

Esta guía te lleva de **cero a tu primer request** pasando por Llavero, sin conocimientos previos.
Ejemplo usado: **OpenAI**, pero aplica igual a Stripe, MercadoPago, AWS S3, etc.

---

## 0. ¿Qué vas a montar?

```
Tu app ──(llv_dev_xxx)──▶ Llavero ──(sk-real-openai)──▶ api.openai.com
```

- Llavero guarda la clave REAL de OpenAI **cifrada**.
- Tu app solo conoce un token `llv_*` de Llavero.
- Ningún secreto real aparece en tu código, repos ni logs.

## 1. Requisitos

Elige una opción:

| Opción | Necesitas |
|---|---|
| **A. Local** | Node.js 22+ (`node --version` para comprobar) |
| **B. Docker** | Docker + Docker Compose |

## 2. Instalar y arrancar

### Opción A — Local

```bash
git clone <este-repo> && cd keyway
npm install

# 1) Genera tu master key (guárdala; la necesitarás SIEMPRE la misma)
export LLAVERO_MASTER_KEY=$(openssl rand -hex 32)
echo $LLAVERO_MASTER_KEY    # ← apunta esto en tu gestor de contraseñas

# 2) (Recomendado) Clave para entrar al dashboard
export LLAVERO_ADMIN_KEY=$(openssl rand -hex 16)
echo $LLAVERO_ADMIN_KEY     # ← apunta esto también

# 3) Arranca
npm run dev
```

### Opción B — Docker

```bash
export LLAVERO_MASTER_KEY=$(openssl rand -hex 32)
export LLAVERO_ADMIN_KEY=$(openssl rand -hex 16)
docker compose up -d
```

> ⚠️ **Importante**: si cambias `LLAVERO_MASTER_KEY`, las credenciales ya cifradas NO se podrán descifrar (error `unable to authenticate data`). Guárdala bien y usa siempre la misma.

## 3. Comprueba que está vivo

```bash
curl http://localhost:3000/health   # → {"status":"ok"}
curl http://localhost:3000/ready    # → {"status":"ready",...}
```

## 4. Conceptos en 30 segundos

| Concepto | Qué es | Ejemplo |
|---|---|---|
| **Service** | Una API externa | OpenAI (`https://api.openai.com`) |
| **Environment** | Entorno del service | `dev`, `staging`, `production` |
| **Credential** | El secreto real, **cifrado** | `sk-...` de OpenAI |
| **Client** | Quien consume (tu app/tú) | `mi-backend` |
| **Token `llv_*`** | La "llave" que usa tu app | `llv_dev_abc123...` |
| **Policy** | Qué puede hacer cada client | "mi-backend puede POST /v1/* en dev" |
| **Alias** | Nombre que apunta a service+env | `openai-current` → openai/staging |

## 5. Paso a paso: OpenAI funcionando

Hay 2 caminos: **Dashboard** (navegador, más fácil) o **CLI** (terminal). Te enseño ambos.

### Camino A — Dashboard (el fácil)

1. Abre `http://localhost:3000/dashboard` → te pedirá login.
2. Entra con tu `LLAVERO_ADMIN_KEY`.
3. **Services → Nuevo service**:
   - Nombre: `OpenAI` · Slug: `openai` · Base URL: `https://api.openai.com` · Driver: `bearer` → **Crear**
4. Entra al service → **Nuevo environment**: nombre `dev` → **Crear**
5. En la misma página → **Nueva credential**:
   - Nombre: `primary`
   - Secreto (JSON): `{"token": "sk-TU-CLAVE-REAL-DE-OPENAI"}` → **Crear**
   - (Desaparece: ya está cifrada. Nunca vuelve a mostrarse.)
6. En la tabla **Environments** → elige `primary v1` → **Asignar**
7. **Clients → Nuevo client**: nombre `mi-app` → **Crear**
8. En la tarjeta de `mi-app` → **Nuevo token**: entorno `dev` → **Generar**
9. **⚠️ COPIA EL TOKEN AHORA** (`llv_dev_...`) — se muestra **una sola vez**.
10. **Policies → Nueva policy**:
    - Client: `mi-app` · Service: `openai`
    - Environments: `dev` · Methods: `POST` · Paths: `/v1/*` → **Guardar**

### Camino B — CLI

```bash
cd cli && npm install
node cli.mjs config        # URL + admin key (una vez)

# Service + environment + credential
node cli.mjs services create --name OpenAI --slug openai \
  --base-url https://api.openai.com --driver bearer
node cli.mjs environments create --service <SERVICE_ID> --name dev
node cli.mjs credentials create --service <SERVICE_ID> --name primary \
  --secret '{"token":"sk-TU-CLAVE-REAL"}'
node cli.mjs environments attach <ENV_ID> <CRED_ID>

# Client + token + policy
node cli.mjs clients create --name mi-app
node cli.mjs clients token --client <CLIENT_ID> --env dev   # ⚠️ copia el llv_dev_...
node cli.mjs policies upsert --client <CLIENT_ID> --service <SERVICE_ID> \
  --environments dev --methods POST --paths '/v1/*'
```

> Los `<..._ID>` los ves en cada respuesta, o con `services list` / `clients list`.

## 6. Tu primer request 🎉

```bash
curl -X POST http://localhost:3000/gateway/openai/v1/models \
  -H 'Authorization: Bearer llv_dev_TU-TOKEN' \
  -H 'x-llavero-env: dev'
```

O con el CLI (más corto):

```bash
node cli.mjs call openai /v1/models --env dev --token llv_dev_TU-TOKEN
```

**Qué pasó por dentro**: Llavero validó tu token → revisó la policy → encontró `openai/dev`
→ descifró `sk-real` en memoria → el driver `bearer` puso `Authorization: Bearer sk-real`
→ llamó a `api.openai.com` → te devolvió la respuesta. Tu token llv_* jamás salió a internet,
y `sk-real` jamás llegó a tu app.

## 7. Token para ENTRAR al dashboard (admin)

El dashboard acepta también tokens `llv_*`, pero **solo de clients admin**:

1. **Clients → Nuevo client**: nombre `mi-admin`, marca ☑ **es admin** → Crear
2. Genera un token para `mi-admin` (igual que antes).
3. En `/dashboard/login` escribe ese `llv_*` como password.

> Un token de un client NORMAL no abre el dashboard (403). Es a propósito: las apps
> consumidoras no deben poder administrar Llavero.

## 8. Rotar una credencial sin tocar tu app

1. Services → OpenAI → **Nueva credential** `primary` con la nueva clave → queda como `v2`.
2. En **Environments** asigna `primary v2`.
3. Listo: tu app sigue usando el mismo `llv_*` y path. El secreto nuevo se usa al instante.

## 9. Aliases: cambiar staging ↔ production sin tocar tu app

1. Crea los environments `staging` y `production` (con sus credentials).
2. **Aliases → Nuevo alias**: `openai-current` → `openai / staging`.
3. Tu app llama siempre a `/gateway/openai-current/v1/...` (sin header `x-llavero-env`).
4. El día del deploy: **Aliases → Reapuntar** → `openai / production`. Cero cambios en apps.

## 10. Errores típicos (y su causa)

| Status | Significa | Solución |
|---|---|---|
| `401 INVALID_CLIENT_TOKEN` | token llv_* malo, revocado o expirado | revisa el token; crea uno nuevo |
| `403 POLICY_DENIED` | la policy no cubre env/method/path | ajusta la policy (`*` = todo) |
| `400 BAD_REQUEST` | falta `x-llavero-env` (o el env no existe) | usa el header o un alias |
| `400 origin mismatch` | el path intenta salir del host registrado | normal: SSRF bloqueado |
| `503 DRIVER_UNAVAILABLE` | el driver está deshabilitado | `llavero drivers enable bearer` |
| `429 RATE_LIMITED` | el plugin rate-limit cortó | `llavero plugins disable rate-limit` |
| `502 UPSTREAM_ERROR` | el proveedor falló/caído | mira audit: `llavero audit` |
| decrypt: `unable to authenticate data` | cambiaste `LLAVERO_MASTER_KEY` | vuelve a la master key original |

## 11. Ejemplos de secret por proveedor

| Proveedor | driver | secret (JSON) |
|---|---|---|
| OpenAI / Stripe / MercadoPago | `bearer` | `{"token":"sk-..."}` |
| Google / Firebase | `oauth2` | `{"clientId":"...","clientSecret":"...","refreshToken":"...","tokenEndpoint":"https://oauth2.googleapis.com/token"}` |
| AWS S3 | `aws-sigv4` | `{"accessKeyId":"...","secretAccessKey":"...","region":"us-east-1","service":"s3"}` |
| API key en header | `api-key` | `{"apiKey":"..."}` + driverConfig `{"location":"header","name":"X-API-Key"}` |

> Demo lista para probar: `cd examples/client-demo && npm run provision` y luego `npm run demo:openai`.

¡Listo! Con esto ya operas Llavero de punta a punta.
