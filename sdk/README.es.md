<p align="center">
  <img src="../images/logo.png" alt="Llavero Logo" height="80"/>
  &nbsp;&nbsp;
  <img src="../images/storitime.png" alt="by Storitime" height="40"/>
</p>

# llavero-sdk

[English](README.md) | **Español**

SDK de cliente para operar un gateway Llavero (Admin API + ejecución por el gateway).
Cero dependencias (`fetch` nativo, Node 22+).

> 📚 **Documentación**: [README principal](../README.es.md) · [CLI](../cli/README.es.md) · [Tutorial](../docs/TUTORIAL.es.md) · [Ejemplos](../examples/client-demo/README.es.md)

## Uso

```js
import { LlaveroClient, resolveConfig, saveConfig } from 'llavero-sdk';

// Config explícita, o resolveConfig() → env > ~/.llavero/config.json > default
const llavero = new LlaveroClient({ url: 'http://localhost:3000', adminKey: 'mi-clave' });

// Control plane (Admin API)
const service = await llavero.createService({
  name: 'OpenAI', slug: 'openai', baseUrl: 'https://api.openai.com', authDriver: 'bearer',
});
const env = await llavero.createEnvironment({ serviceId: service.id, name: 'dev' });
const cred = await llavero.createCredential({
  serviceId: service.id, name: 'primary', secret: { token: 'sk-...' },
});
await llavero.attachCredential(env.id, cred.id);

const client = await llavero.createClient({ name: 'mi-app' });
const { token } = await llavero.createToken(client.id, { environment: 'dev' }); // se muestra una vez
await llavero.upsertPolicy({
  clientId: client.id, serviceId: service.id,
  environments: ['dev'], methods: ['POST'], paths: ['/v1/*'],
});

// Data plane (ejecutar por el gateway)
const response = await llavero.call('openai', {
  method: 'POST', path: '/v1/responses', env: 'dev', token,
  body: { model: 'gpt-4o-mini', input: 'hola' },
});
```

## API

- Services: `listServices/createService/getService/updateService`
- Environments: `createEnvironment/listEnvironments/attachCredential`
- Credentials: `createCredential/listCredentials`
- Aliases: `listAliases/createAlias/retargetAlias`
- Clients: `listClients/createClient/setClientEnabled`
- Tokens: `createToken/listTokens/revokeToken`
- Policies: `listPolicies/upsertPolicy`
- Audit: `getAudit(limit)`
- Drivers/Plugins: `listDrivers/setDriverEnabled/listPlugins/setPluginEnabled`
- Gateway: `call(serviceRef, { method, path, env, headers, body, token })` → `Response` (sin consumir: streaming)

## Config helpers

`loadConfig()`, `saveConfig({ url, adminKey, token })`, `resolveConfig()` — leen/escriben
`~/.llavero/config.json`. Prioridad: env (`LLAVERO_URL`, `LLAVERO_ADMIN_KEY`, `LLAVERO_TOKEN`)
> archivo > default.
