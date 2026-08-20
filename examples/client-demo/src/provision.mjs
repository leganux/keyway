/**
 * Provisioning idempotente de los demos vía Admin API.
 *
 * Crea services, environments (dev), credentials (PLACEHOLDER — reemplazables),
 * las asigna, crea el client 'client-demo', su policy y un token llv_* que se
 * guarda en .env para los demos.
 */
import { writeFileSync } from 'node:fs';

const ADMIN = `${process.env.LLAVERO_URL ?? 'http://localhost:3000'}/admin`;
const ADMIN_KEY = process.env.LLAVERO_ADMIN_KEY;

const SERVICES = [
  { name: 'OpenAI', slug: 'openai', baseUrl: 'https://api.openai.com', authDriver: 'bearer', secret: { token: 'sk-REEMPLAZA' } },
  { name: 'MercadoPago', slug: 'mercadopago', baseUrl: 'https://api.mercadopago.com', authDriver: 'bearer', secret: { token: 'APP_USR-REEMPLAZA' } },
  {
    name: 'Google / Firebase',
    slug: 'google',
    baseUrl: 'https://www.googleapis.com',
    authDriver: 'oauth2',
    secret: {
      clientId: 'REEMPLAZA',
      clientSecret: 'REEMPLAZA',
      refreshToken: 'REEMPLAZA',
      tokenEndpoint: 'https://oauth2.googleapis.com/token',
    },
  },
  { name: 'Stripe', slug: 'stripe', baseUrl: 'https://api.stripe.com', authDriver: 'bearer', secret: { token: 'sk_live_REEMPLAZA' } },
  {
    name: 'Amazon S3',
    slug: 'aws-s3',
    baseUrl: 'https://s3.amazonaws.com',
    authDriver: 'aws-sigv4',
    secret: { accessKeyId: 'REEMPLAZA', secretAccessKey: 'REEMPLAZA', region: 'us-east-1', service: 's3' },
  },
  {
    name: 'Demo API-Key',
    slug: 'apikey-demo',
    baseUrl: 'https://httpbin.org',
    authDriver: 'api-key',
    driverConfig: { location: 'header', name: 'X-Api-Key' },
    secret: { apiKey: 'demo-key-123' },
  },
];

const headers = { 'content-type': 'application/json' };
if (ADMIN_KEY) headers['x-llavero-admin-key'] = ADMIN_KEY;

async function call(method, path, body) {
  const response = await fetch(`${ADMIN}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const payload = await response.json().catch(() => ({}));
  return { status: response.status, payload };
}

async function getJson(path) {
  return (await call('GET', path)).payload;
}

async function postIfMissing(listPath, matchFn, body, createPath) {
  const existing = (await getJson(listPath)).find(matchFn);
  if (existing) {
    return { created: false, entity: existing };
  }
  const result = await call('POST', createPath, body);
  if (result.status >= 400) {
    throw new Error(`${createPath} → ${result.status}: ${JSON.stringify(result.payload)}`);
  }
  return { created: true, entity: result.payload };
}

console.log(`Provisionando contra ${ADMIN}…\n`);

const services = [];
for (const s of SERVICES) {
  const service = (await postIfMissing('/services', (x) => x.slug === s.slug, s, '/services')).entity;
  services.push({ ...s, service });
  console.log(`${service.slug} (${service.authDriver}) ✓`);

  const environment = (
    await postIfMissing(
      `/services/${service.id}/environments`,
      (x) => x.name === 'dev',
      { serviceId: service.id, name: 'dev' },
      '/environments',
    )
  ).entity;

  const credentials = await getJson(`/services/${service.id}/credentials`);
  let credential = credentials[0];
  if (!credential) {
    credential = (
      await call('POST', '/credentials', { serviceId: service.id, name: 'primary', secret: s.secret })
    ).payload;
    console.log('  credential placeholder creada (reemplázala con tu secret real)');
  }
  await call('POST', `/environments/${environment.id}/credential`, { credentialId: credential.id });
}

// Client + policy (permisos amplios para el demo)
const client = (
  await postIfMissing('/clients', (x) => x.name === 'client-demo', { name: 'client-demo' }, '/clients')
).entity;
console.log(`\nclient-demo ✓`);

for (const s of services) {
  await call('POST', '/policies', {
    clientId: client.id,
    serviceId: s.service.id,
    environments: ['dev'],
    methods: ['GET', 'POST', 'PUT', 'DELETE'],
    paths: ['*'],
  });
}
console.log('policies ✓');

// Token llv_* — creado solo si no hay .env previo
let token;
try {
  const tokens = await getJson(`/clients/${client.id}/tokens`);
  if (tokens.length > 0 && process.env.LLAVERO_TOKEN) {
    token = process.env.LLAVERO_TOKEN;
    console.log('token reutilizado del ambiente');
  } else if (tokens.length > 0) {
    console.log('ya existe un token (solo el prefix es visible). Creando uno nuevo…');
  }
} catch {
  // continuar
}
if (!token) {
  const created = (await call('POST', `/clients/${client.id}/tokens`, { environment: 'dev' })).payload;
  token = created.token;
  console.log(`token generado ✓ (prefix ${created.prefix})`);
}

writeFileSync(
  new URL('../.env', import.meta.url),
  `LLAVERO_URL=${process.env.LLAVERO_URL ?? 'http://localhost:3000'}\nLLAVERO_TOKEN=${token}\n`,
);
console.log('\n.env escrito. Corre los demos:');
console.log('  npm run demo:openai | demo:mercadopago | demo:google | demo:stripe | demo:aws-s3 | demo:api-key');
