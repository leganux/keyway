import { createContainer } from '../src/bootstrap.js';

/**
 * Seed de servicios de ejemplo (spec §51-56).
 *
 * Idempotente: omite lo que ya exista. NO incluye secrets reales:
 * las credentials usan placeholders que debes reemplazar.
 *
 * Uso: npm run seed
 */

const PLACEHOLDER = 'REEMPLAZA-CON-TU-SECRET';

const EXAMPLES = [
  {
    name: 'OpenAI',
    slug: 'openai',
    baseUrl: 'https://api.openai.com',
    authDriver: 'bearer',
    driverConfig: undefined,
    secret: { token: `sk-${PLACEHOLDER}` },
  },
  {
    name: 'Stripe',
    slug: 'stripe',
    baseUrl: 'https://api.stripe.com',
    authDriver: 'bearer',
    driverConfig: undefined,
    secret: { token: `sk_live_${PLACEHOLDER}` },
  },
  {
    name: 'MercadoPago',
    slug: 'mercadopago',
    baseUrl: 'https://api.mercadopago.com',
    authDriver: 'bearer',
    driverConfig: undefined,
    secret: { token: `APP_USR-${PLACEHOLDER}` },
  },
  {
    name: 'Google APIs',
    slug: 'google',
    baseUrl: 'https://www.googleapis.com',
    authDriver: 'oauth2',
    driverConfig: undefined,
    secret: {
      clientId: PLACEHOLDER,
      clientSecret: PLACEHOLDER,
      refreshToken: PLACEHOLDER,
      tokenEndpoint: 'https://oauth2.googleapis.com/token',
    },
  },
  {
    name: 'Amazon S3',
    slug: 'aws-s3',
    baseUrl: 'https://s3.amazonaws.com',
    authDriver: 'aws-sigv4',
    driverConfig: undefined,
    secret: {
      accessKeyId: PLACEHOLDER,
      secretAccessKey: PLACEHOLDER,
      region: 'us-east-1',
      service: 's3',
    },
  },
] as const;

const ENVIRONMENTS = ['dev', 'staging', 'production'] as const;

const container = await createContainer();
const { serviceManager, environmentManager, credentialManager, logger } = container;

for (const example of EXAMPLES) {
  try {
    await serviceManager.getBySlug(example.slug);
    logger.info(`skip (ya existe): ${example.slug}`);
    continue;
  } catch {
    // no existe → crear
  }

  const service = await serviceManager.create({
    name: example.name,
    slug: example.slug,
    baseUrl: example.baseUrl,
    authDriver: example.authDriver,
    driverConfig: example.driverConfig,
  });

  const credential = await credentialManager.create({
    serviceId: service.id,
    name: 'primary',
    secret: example.secret as Record<string, unknown>,
  });

  for (const envName of ENVIRONMENTS) {
    const environment = await environmentManager.create({ serviceId: service.id, name: envName });
    await environmentManager.attachCredential(environment.id, credential.id);
  }

  logger.info(`creado: ${example.slug} (${example.authDriver}) con environments ${ENVIRONMENTS.join(', ')}`);
}

logger.info('seed completado. Reemplaza los secrets placeholder con credenciales reales.');
container.db.close();
