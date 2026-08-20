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

/**
 * Pide al usuario un valor por consola si no fue proporcionado.
 * @param {import('node:readline/promises').Interface} rl
 * @param {string} value  - valor actual (puede ser undefined/null/'')
 * @param {string} label  - texto que se muestra al usuario
 * @param {boolean} required - si true y el usuario no escribe nada, vuelve a pedir
 * @returns {Promise<string>}
 */
async function prompt(rl, value, label, required = true) {
  if (value !== undefined && value !== null && value !== '') return value;
  let answer = '';
  while (required && !answer.trim()) {
    answer = await rl.question(`  → ${label}: `);
    if (required && !answer.trim()) {
      console.log(`    ⚠️  "${label}" es obligatorio, por favor ingresa un valor.`);
    }
  }
  if (!required && !answer.trim()) return undefined;
  return answer.trim();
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
  .option('--name <name>')
  .option('--slug <slug>')
  .option('--base-url <url>')
  .option('--driver <driver>')
  .option('--driver-config <json>')
  .action(async (options) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    console.log('📦 Crear servicio — completa los datos faltantes:');
    const name = await prompt(rl, options.name, 'Nombre del servicio (--name)');
    const slug = await prompt(rl, options.slug, 'Slug del servicio (--slug)');
    const baseUrl = await prompt(rl, options.baseUrl, 'URL base del upstream (--base-url)');
    const driver = await prompt(rl, options.driver, 'Auth driver (--driver)');
    let driverConfig = options.driverConfig;
    if (!driverConfig) {
      const dc = await rl.question('  → Driver config JSON (--driver-config, opcional, Enter para omitir): ');
      driverConfig = dc.trim() || undefined;
    }
    rl.close();
    printJson(
      await client().createService({
        name,
        slug,
        baseUrl,
        authDriver: driver,
        driverConfig: driverConfig ? JSON.parse(driverConfig) : undefined,
      }),
    );
  });
services
  .command('get <id>')
  .action(async (id) => printJson(await client().getService(id)));

// ---------- environments ----------
const environments = program.command('environments').description('Environments por service');
environments
  .command('create')
  .option('--service <serviceId>')
  .option('--name <name>')
  .action(async (options) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    console.log('🌐 Crear environment — completa los datos faltantes:');
    const service = await prompt(rl, options.service, 'ID del servicio (--service)');
    const name = await prompt(rl, options.name, 'Nombre del environment (--name)');
    rl.close();
    printJson(
      await client().createEnvironment({ serviceId: service, name }),
    );
  });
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
  .option('--service <serviceId>')
  .option('--name <name>')
  .option('--secret <json>', 'JSON del secreto, p.ej. \'{"token":"sk-..."}\'')
  .action(async (options) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    console.log('🔑 Crear credential — completa los datos faltantes:');
    const service = await prompt(rl, options.service, 'ID del servicio (--service)');
    const name = await prompt(rl, options.name, 'Nombre de la credential (--name)');
    const secret = await prompt(rl, options.secret, 'Secreto en JSON (--secret), p.ej. {"token":"sk-..."}');
    rl.close();
    printJson(
      await client().createCredential({
        serviceId: service,
        name,
        secret: JSON.parse(secret),
      }),
    );
  });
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
  .option('--name <name>')
  .option('--service <serviceId>')
  .option('--environment <environmentId>')
  .action(async (options) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    console.log('🏷️  Crear alias — completa los datos faltantes:');
    const name = await prompt(rl, options.name, 'Nombre del alias (--name)');
    const service = await prompt(rl, options.service, 'ID del servicio (--service)');
    const environment = await prompt(rl, options.environment, 'ID del environment (--environment)');
    rl.close();
    printJson(
      await client().createAlias({
        name,
        serviceId: service,
        environmentId: environment,
      }),
    );
  });
aliases
  .command('retarget <name>')
  .option('--service <serviceId>')
  .option('--environment <environmentId>')
  .action(async (name, options) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    console.log('🔄 Retarget alias — completa los datos faltantes:');
    const service = await prompt(rl, options.service, 'ID del servicio (--service)');
    const environment = await prompt(rl, options.environment, 'ID del environment (--environment)');
    rl.close();
    printJson(
      await client().retargetAlias(name, {
        serviceId: service,
        environmentId: environment,
      }),
    );
  });

// ---------- clients ----------
const clients = program.command('clients').description('Clients');
clients
  .command('list')
  .action(async () => printJson(await client().listClients()));
clients
  .command('create')
  .option('--name <name>')
  .option('--description <text>')
  .action(async (options) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    console.log('👤 Crear client — completa los datos faltantes:');
    const name = await prompt(rl, options.name, 'Nombre del client (--name)');
    let description = options.description;
    if (!description) {
      const d = await rl.question('  → Descripción (--description, opcional, Enter para omitir): ');
      description = d.trim() || undefined;
    }
    rl.close();
    printJson(
      await client().createClient({ name, description }),
    );
  });
clients
  .command('tokens <clientId>')
  .description('Lista tokens de un client (sin hash)')
  .action(async (clientId) => printJson(await client().listTokens(clientId)));
clients
  .command('token')
  .description('Genera un token (se muestra una sola vez)')
  .option('--client <clientId>')
  .option('--env <env>', 'dev|stg|prod...')
  .action(async (options) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    console.log('🎟️  Generar token — completa los datos faltantes:');
    const clientId = await prompt(rl, options.client, 'ID del client (--client)');
    let env = options.env;
    if (!env) {
      const e = await rl.question('  → Environment (--env, p.ej. dev/stg/prod, Enter para "dev"): ');
      env = e.trim() || 'dev';
    }
    rl.close();
    printJson(await client().createToken(clientId, { environment: env }));
  });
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
  .option('--client <clientId>')
  .option('--service <serviceId>')
  .option('--environments <csv>')
  .option('--methods <csv>')
  .option('--paths <csv>')
  .action(async (options) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    console.log('📋 Crear/actualizar policy — completa los datos faltantes:');
    const clientId = await prompt(rl, options.client, 'ID del client (--client)');
    const service = await prompt(rl, options.service, 'ID del servicio (--service)');
    const environments = await prompt(rl, options.environments, 'Environments separados por coma (--environments), p.ej. dev,prod');
    const methods = await prompt(rl, options.methods, 'Métodos HTTP separados por coma (--methods), p.ej. GET,POST');
    const paths = await prompt(rl, options.paths, 'Rutas separadas por coma (--paths), p.ej. /v1/*,/health');
    rl.close();
    printJson(
      await client().upsertPolicy({
        clientId,
        serviceId: service,
        environments: environments.split(','),
        methods: methods.split(','),
        paths: paths.split(','),
      }),
    );
  });

// ---------- seed ----------
program
  .command('seed')
  .description('Crea servicios, environments, credentials, clients, policies y aliases a partir de un JSON')
  .option('--file <path>', 'ruta al archivo JSON de seed (por defecto: seed.json)')
  .option('--dry-run', 'muestra lo que se haría sin ejecutar nada')
  .action(async (options) => {
    const { readFileSync } = await import('node:fs');
    const { resolve } = await import('node:path');

    const filePath = resolve(options.file ?? 'seed.json');
    let seedData;
    try {
      seedData = JSON.parse(readFileSync(filePath, 'utf8'));
    } catch (err) {
      console.error(`❌ No se pudo leer el archivo de seed "${filePath}": ${err.message}`);
      process.exitCode = 1;
      return;
    }

    const dryRun = Boolean(options.dryRun);
    if (dryRun) console.log('🔍 DRY-RUN activo — no se ejecutará ninguna llamada a la API.\n');

    const c = client();
    const output = {
      services: [],
      environments: [],
      credentials: [],
      clients: [],
      tokens: [],
      policies: [],
      aliases: [],
    };

    // ── 1. Services ──────────────────────────────────────────────────────────
    for (const svc of seedData.services ?? []) {
      console.log(`📦 Servicio: ${svc.name} (${svc.slug})`);
      if (dryRun) { output.services.push({ ...svc, id: '<dry-run>' }); continue; }
      try {
        const created = await c.createService({
          name: svc.name,
          slug: svc.slug,
          baseUrl: svc.baseUrl,
          authDriver: svc.authDriver,
          driverConfig: svc.driverConfig,
        });
        console.log(`  ✅ Creado id=${created.id}`);
        output.services.push(created);

        // ── 1a. Credentials del servicio ────────────────────────────────────
        const credMap = {};
        for (const cred of svc.credentials ?? []) {
          console.log(`  🔑 Credential: ${cred.name}`);
          const createdCred = await c.createCredential({
            serviceId: created.id,
            name: cred.name,
            secret: cred.secret,
          });
          console.log(`     ✅ Creada id=${createdCred.id}`);
          output.credentials.push({ serviceSlug: svc.slug, ...createdCred });
          credMap[cred.name] = createdCred.id;
        }

        // ── 1b. Environments del servicio ────────────────────────────────────
        for (const env of svc.environments ?? []) {
          console.log(`  🌐 Environment: ${env.name}`);
          const createdEnv = await c.createEnvironment({ serviceId: created.id, name: env.name });
          console.log(`     ✅ Creado id=${createdEnv.id}`);
          output.environments.push({ serviceSlug: svc.slug, ...createdEnv });

          // attach credential si se especificó
          if (env.credential && credMap[env.credential]) {
            await c.attachCredential(createdEnv.id, credMap[env.credential]);
            console.log(`     🔗 Credential "${env.credential}" adjuntada`);
          }
        }
      } catch (err) {
        console.error(`  ❌ Error al crear servicio "${svc.name}": ${err.message}`);
      }
    }

    // ── 2. Clients ────────────────────────────────────────────────────────────
    const clientMap = {}; // name → id
    for (const cl of seedData.clients ?? []) {
      console.log(`👤 Client: ${cl.name}`);
      if (dryRun) { clientMap[cl.name] = '<dry-run>'; output.clients.push({ ...cl, id: '<dry-run>' }); continue; }
      try {
        const created = await c.createClient({ name: cl.name, description: cl.description });
        console.log(`  ✅ Creado id=${created.id}`);
        output.clients.push(created);
        clientMap[cl.name] = created.id;

        // tokens
        for (const tok of cl.tokens ?? []) {
          const env = tok.env ?? 'dev';
          const createdToken = await c.createToken(created.id, { environment: env });
          console.log(`  🎟️  Token env=${env}: ${createdToken.token ?? createdToken.id} (⚠️ cópialo ahora)`);
          output.tokens.push({ clientName: cl.name, env, ...createdToken });
        }
      } catch (err) {
        console.error(`  ❌ Error al crear client "${cl.name}": ${err.message}`);
      }
    }

    // ── 3. Policies ───────────────────────────────────────────────────────────
    for (const pol of seedData.policies ?? []) {
      console.log(`📋 Policy: client=${pol.client} service=${pol.service}`);
      if (dryRun) { output.policies.push(pol); continue; }

      // resolver IDs de servicios si se pasaron slugs
      let serviceId = pol.serviceId;
      if (!serviceId && pol.service) {
        try {
          const list = await c.listServices();
          const found = list.find((s) => s.slug === pol.service || s.id === pol.service);
          serviceId = found?.id ?? pol.service;
        } catch { serviceId = pol.service; }
      }

      // resolver ID de client si se pasó nombre
      const clientId = clientMap[pol.client] ?? pol.clientId ?? pol.client;

      try {
        const created = await c.upsertPolicy({
          clientId,
          serviceId,
          environments: Array.isArray(pol.environments) ? pol.environments : pol.environments.split(','),
          methods: Array.isArray(pol.methods) ? pol.methods : pol.methods.split(','),
          paths: Array.isArray(pol.paths) ? pol.paths : pol.paths.split(','),
        });
        console.log(`  ✅ Policy creada/actualizada`);
        output.policies.push(created);
      } catch (err) {
        console.error(`  ❌ Error en policy: ${err.message}`);
      }
    }

    // ── 4. Aliases ────────────────────────────────────────────────────────────
    for (const al of seedData.aliases ?? []) {
      console.log(`🏷️  Alias: ${al.name}`);
      if (dryRun) { output.aliases.push(al); continue; }

      // resolver serviceId / environmentId por slug/name
      let serviceId = al.serviceId;
      let environmentId = al.environmentId;

      if (!serviceId && al.serviceSlug) {
        try {
          const list = await c.listServices();
          const found = list.find((s) => s.slug === al.serviceSlug || s.id === al.serviceSlug);
          serviceId = found?.id;
        } catch { serviceId = al.serviceSlug; }
      }

      if (!environmentId && al.environmentName && serviceId) {
        try {
          const list = await c.listEnvironments(serviceId);
          const found = list.find((e) => e.name === al.environmentName || e.id === al.environmentName);
          environmentId = found?.id;
        } catch { environmentId = al.environmentName; }
      }

      try {
        const created = await c.createAlias({
          name: al.name,
          serviceId: serviceId ?? al.service,
          environmentId: environmentId ?? al.environment,
        });
        console.log(`  ✅ Alias creado id=${created.id}`);
        output.aliases.push(created);
      } catch (err) {
        console.error(`  ❌ Error al crear alias "${al.name}": ${err.message}`);
      }
    }

    console.log('\n✅ Seed completado.\n');
    console.log('📄 Output resumen:');
    printJson(output);
  });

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
