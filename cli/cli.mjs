#!/usr/bin/env node
/**
 * CLI de Llavero. Usa llavero-sdk (../sdk) internamente.
 *
 * Config: guarda url + admin key en ~/.llavero/config.json.
 */
import { Command } from 'commander';
import { createInterface } from 'node:readline/promises';
import { LlaveroClient, loadConfig, resolveConfig, saveConfig } from '../sdk/index.js';

const program = new Command();
program
  .name('llavero')
  .description('CLI de Llavero — Credential-Aware Reverse Proxy')
  .version('0.1.0');

function client() {
  return new LlaveroClient(resolveConfig());
}

function printJson(value) {
  console.log(JSON.stringify(value, null, 2));
}

// ---------- config ----------
program
  .command('config')
  .description('Configura la URL y la admin key (interactivo) → ~/.llavero/config.json')
  .option('--token <token>', 'también guardar un token llv_* para `call`')
  .action(async (options) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const current = loadConfig();

    const urlAnswer = await rl.question(
      `URL de Llavero [${current.url ?? 'http://localhost:3000'}]: `,
    );
    const url = urlAnswer.trim() || current.url || 'http://localhost:3000';
    const keyAnswer = await rl.question(
      'Llavero admin key (x-llavero-admin-key; vacío sin clave): ',
    );
    const adminKey = keyAnswer.trim() || null;
    rl.close();

    // Verificar conectividad antes de guardar
    try {
      const check = new LlaveroClient({ url, adminKey });
      const health = await fetch(`${url.replace(/\/$/, '')}/health`);
      if (!health.ok) throw new Error(`status ${health.status}`);
      if (adminKey) await check.listServices();
    } catch (error) {
      console.error(`❌ No se pudo conectar a ${url}: ${error.message}`);
      process.exitCode = 1;
      return;
    }

    saveConfig({ url, adminKey, ...(options.token ? { token: options.token } : {}) });
    console.log(`✅ Config guardada en ~/.llavero/config.json (${url})`);
  });

// ---------- services ----------
const services = program.command('services').description('Services (upstreams)');
services
  .command('list')
  .action(async () => printJson(await client().listServices()));
services
  .command('create')
  .requiredOption('--name <name>')
  .requiredOption('--slug <slug>')
  .requiredOption('--base-url <url>')
  .requiredOption('--driver <driver>')
  .option('--driver-config <json>')
  .action(async (options) =>
    printJson(
      await client().createService({
        name: options.name,
        slug: options.slug,
        baseUrl: options.baseUrl,
        authDriver: options.driver,
        driverConfig: options.driverConfig ? JSON.parse(options.driverConfig) : undefined,
      }),
    ),
  );
services
  .command('get <id>')
  .action(async (id) => printJson(await client().getService(id)));

// ---------- environments ----------
const environments = program.command('environments').description('Environments por service');
environments
  .command('create')
  .requiredOption('--service <serviceId>')
  .requiredOption('--name <name>')
  .action(async (options) =>
    printJson(
      await client().createEnvironment({ serviceId: options.service, name: options.name }),
    ),
  );
environments
  .command('list <serviceId>')
  .action(async (serviceId) => printJson(await client().listEnvironments(serviceId)));
environments
  .command('attach <environmentId> <credentialId>')
  .description('Asigna una credential a un environment')
  .action(async (environmentId, credentialId) =>
    printJson(await client().attachCredential(environmentId, credentialId)),
  );

// ---------- credentials ----------
const credentials = program.command('credentials').description('Credentials (cifradas)');
credentials
  .command('create')
  .requiredOption('--service <serviceId>')
  .requiredOption('--name <name>')
  .requiredOption('--secret <json>', 'JSON del secreto, p.ej. \'{"token":"sk-..."}\'')
  .action(async (options) =>
    printJson(
      await client().createCredential({
        serviceId: options.service,
        name: options.name,
        secret: JSON.parse(options.secret),
      }),
    ),
  );
credentials
  .command('list <serviceId>')
  .action(async (serviceId) => printJson(await client().listCredentials(serviceId)));

// ---------- aliases ----------
const aliases = program.command('aliases').description('Aliases (service+environment)');
aliases
  .command('list')
  .action(async () => printJson(await client().listAliases()));
aliases
  .command('create')
  .requiredOption('--name <name>')
  .requiredOption('--service <serviceId>')
  .requiredOption('--environment <environmentId>')
  .action(async (options) =>
    printJson(
      await client().createAlias({
        name: options.name,
        serviceId: options.service,
        environmentId: options.environment,
      }),
    ),
  );
aliases
  .command('retarget <name>')
  .requiredOption('--service <serviceId>')
  .requiredOption('--environment <environmentId>')
  .action(async (name, options) =>
    printJson(
      await client().retargetAlias(name, {
        serviceId: options.service,
        environmentId: options.environment,
      }),
    ),
  );

// ---------- clients ----------
const clients = program.command('clients').description('Clients');
clients
  .command('list')
  .action(async () => printJson(await client().listClients()));
clients
  .command('create')
  .requiredOption('--name <name>')
  .option('--description <text>')
  .action(async (options) =>
    printJson(
      await client().createClient({
        name: options.name,
        description: options.description,
      }),
    ),
  );
clients
  .command('tokens <clientId>')
  .description('Lista tokens de un client (sin hash)')
  .action(async (clientId) => printJson(await client().listTokens(clientId)));
clients
  .command('token')
  .description('Genera un token (se muestra una sola vez)')
  .requiredOption('--client <clientId>')
  .option('--env <env>', 'dev|stg|prod...', 'dev')
  .action(async (options) =>
    printJson(await client().createToken(options.client, { environment: options.env })),
  );
clients
  .command('revoke <tokenId>')
  .action(async (tokenId) => printJson(await client().revokeToken(tokenId)));

// ---------- policies ----------
const policies = program.command('policies').description('Policies (deny by default)');
policies
  .command('list')
  .action(async () => printJson(await client().listPolicies()));
policies
  .command('upsert')
  .requiredOption('--client <clientId>')
  .requiredOption('--service <serviceId>')
  .requiredOption('--environments <csv>')
  .requiredOption('--methods <csv>')
  .requiredOption('--paths <csv>')
  .action(async (options) =>
    printJson(
      await client().upsertPolicy({
        clientId: options.client,
        serviceId: options.service,
        environments: options.environments.split(','),
        methods: options.methods.split(','),
        paths: options.paths.split(','),
      }),
    ),
  );

// ---------- audit ----------
program
  .command('audit')
  .description('Últimas entradas de auditoría')
  .option('--limit <n>', 'máximo 500', '100')
  .action(async (options) => printJson(await client().getAudit(Number(options.limit))));

// ---------- drivers / plugins ----------
const drivers = program.command('drivers').description('Auth drivers activables');
drivers
  .command('list')
  .action(async () => printJson(await client().listDrivers()));
for (const verb of ['enable', 'disable']) {
  drivers
    .command(`${verb} <name>`)
    .action(async (name) =>
      printJson(await client().setDriverEnabled(name, verb === 'enable')),
    );
}

const plugins = program.command('plugins').description('Plugins activables');
plugins
  .command('list')
  .action(async () => printJson(await client().listPlugins()));
for (const verb of ['enable', 'disable']) {
  plugins
    .command(`${verb} <name>`)
    .action(async (name) =>
      printJson(await client().setPluginEnabled(name, verb === 'enable')),
    );
}

// ---------- call (ejecutar por el gateway) ----------
program
  .command('call <serviceRef> [path]')
  .description('Ejecuta un request por el gateway (streaming a stdout)')
  .option('--method <method>', 'GET')
  .option('--env <env>', 'nombre de environment (si no usas alias)')
  .option('--token <token>', 'token llv_* (o LLAVERO_TOKEN / config)')
  .option('--data <body>', 'body (string o JSON)')
  .option('--header <header...>', 'header extra "name:value"')
  .action(async (serviceRef, path = '/', options) => {
    const headers = {};
    for (const h of options.header ?? []) {
      const idx = h.indexOf(':');
      if (idx > 0) headers[h.slice(0, idx).trim()] = h.slice(idx + 1).trim();
    }

    const response = await client().call(serviceRef, {
      method: options.method,
      path,
      env: options.env,
      headers,
      body: options.data,
      token: options.token,
    });

    // Streaming: el body fluye a stdout tal cual
    console.error(`status: ${response.status}`);
    if (response.body) {
      for await (const chunk of response.body) {
        process.stdout.write(chunk);
      }
    }
    process.stdout.write('\n');
  });

program.parse();
