# Demo de cliente — consumir Llavero

[English](README.md) | **Español**

Ejemplos mínimos de cómo una aplicación consume el gateway de Llavero
**sin conocer las credenciales reales** de los proveedores.

Demos incluidos:

| Demo | Proveedor | Driver | Archivo |
|------|-----------|--------|---------|
| OpenAI | api.openai.com | `bearer` | `src/openai.mjs` |
| MercadoPago | api.mercadopago.com | `bearer` | `src/mercadopago.mjs` |
| Firebase / Google | www.googleapis.com | `oauth2` (refresh→access) | `src/google-oauth.mjs` |
| Stripe | api.stripe.com | `bearer` | `src/stripe.mjs` |
| Amazon S3 | s3.amazonaws.com | `aws-sigv4` | `src/aws-s3.mjs` |
| API-Key | httpbin.org | `api-key` (header) | `src/api-key.mjs` |

## Requisitos

- Llavero corriendo (`npm run dev` en el repo raíz, o `docker compose up -d`).
- Node.js 22+ (los demos usan `fetch` nativo, cero dependencias).

## 1. Provisioning

```bash
cd examples/client-demo
npm run provision
```

Esto crea (idempotente) vía Admin API:

- los services de los demos (con credentials **placeholder**),
- el environment `dev` de cada uno y su asignación,
- el client `client-demo` con policies amplias,
- un token `llv_dev_*` → se guarda en `.env`.

> Si tu Llavero tiene `LLAVERO_ADMIN_KEY`, expórtala antes:
> `export LLAVERO_ADMIN_KEY=tu-clave`.

## 2. Secrets reales

Las credentials se crean con placeholders (`REEMPLAZA`). Reemplázalos desde el
dashboard (`/dashboard/services`) o la Admin API (`POST /admin/credentials`).
Sin ellos, los demos mostrarán el error del upstream (unauthorized, etc.) —
lo cual también demuestra que la llamada sí llega firmada al proveedor.

## 3. Ejecutar los demos

```bash
npm run demo:openai       # POST /v1/responses + GET /v1/models
npm run demo:mercadopago  # payment_methods + creación de pago sandbox
npm run demo:google       # Firebase Identity Toolkit + OAuth userinfo
npm run demo:stripe       # productos + balance
npm run demo:aws-s3       # PUT/GET object (firma SigV4); exporta S3_BUCKET=tu-bucket
npm run demo:api-key      # httpbin refleja el header X-Api-Key inyectado
```

## Lo que demuestra

1. La app solo conoce `llv_dev_*` (en `.env`).
2. El secreto real (sk-..., APP_USR-..., AWS keys, refresh token) vive cifrado en Llavero.
3. Cada request pasa: autenticación → policy → environment → credencial descifrada → driver → upstream.
4. En `demo:google`, Llavero hace el flujo OAuth2 completo (refresh_token → access_token → request)
   cada vez que el access token expira.

Para revocar el token del demo: Dashboard → Clients → Revocar, o
`POST /admin/tokens/<id>/revoke`.
