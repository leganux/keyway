<p align="center">
  <img src="../images/logo.png" alt="Llavero Logo" height="80"/>
  &nbsp;&nbsp;
  <img src="../images/storitime.png" alt="by Storitime" height="40"/>
</p>

# llavero-sdk

Client SDK to operate a Llavero gateway (Admin API + gateway execution).
Zero dependencies (native `fetch`, Node 22+).

**English** | [Español](README.es.md)

> 📚 **Documentation**: [Main README](../README.md) · [CLI](../cli/README.md) · [Tutorial](../docs/TUTORIAL.md) · [Examples](../examples/client-demo/README.md)

## Usage

```js
import { LlaveroClient, resolveConfig, saveConfig } from 'llavero-sdk';

// Explicit config, or resolveConfig() → env > ~/.llavero/config.json > default
const llavero = new LlaveroClient({ url: 'http://localhost:3000', adminKey: 'my-key' });

// Control plane (Admin API)
const service = await llavero.createService({
  name: 'OpenAI', slug: 'openai', baseUrl: 'https://api.openai.com', authDriver: 'bearer',
});
const env = await llavero.createEnvironment({ serviceId: service.id, name: 'dev' });
const cred = await llavero.createCredential({
  serviceId: service.id, name: 'primary', secret: { token: 'sk-...' },
});
await llavero.attachCredential(env.id, cred.id);

const client = await llavero.createClient({ name: 'my-app' });
const { token } = await llavero.createToken(client.id, { environment: 'dev' }); // shown once
await llavero.upsertPolicy({
  clientId: client.id, serviceId: service.id,
  environments: ['dev'], methods: ['POST'], paths: ['/v1/*'],
});

// Data plane (execute through the gateway)
const response = await llavero.call('openai', {
  method: 'POST', path: '/v1/responses', env: 'dev', token,
  body: { model: 'gpt-4o-mini', input: 'hello' },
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
- Gateway: `call(serviceRef, { method, path, env, headers, body, token })` → `Response` (unconsumed: streaming)

## Config helpers

`loadConfig()`, `saveConfig({ url, adminKey, token })`, `resolveConfig()` — read/write
`~/.llavero/config.json`. Priority: env (`LLAVERO_URL`, `LLAVERO_ADMIN_KEY`, `LLAVERO_TOKEN`)
> file > default.
