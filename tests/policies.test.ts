import { beforeEach, describe, expect, it } from 'vitest';
import { createContainer, type AppContainer } from '../src/bootstrap.js';
import { PolicyDeniedError } from '../src/core/errors/index.js';
import type { PolicyCheck } from '../src/policies/PolicyEngine.js';

const env: NodeJS.ProcessEnv = {
  NODE_ENV: 'test',
  DATABASE_URL: ':memory:',
  LLAVERO_MASTER_KEY: 'a'.repeat(64),
  LOG_LEVEL: 'silent',
};

describe('PolicyEngine', () => {
  let container: AppContainer;
  let check: PolicyCheck;

  beforeEach(async () => {
    container = await createContainer({ env });
    const client = await container.clientManager.create({ name: 'excemedis-backend' });
    const service = await container.serviceManager.create({
      name: 'OpenAI',
      slug: 'openai',
      baseUrl: 'https://api.openai.com',
      authDriver: 'bearer',
    });
    check = {
      clientId: client.id,
      serviceId: service.id,
      environment: 'staging',
      method: 'POST',
      path: '/v1/responses',
    };
  });

  it('deny by default: sin policy, todo se rechaza', async () => {
    await expect(container.policyEngine.assertAllowed(check)).rejects.toBeInstanceOf(
      PolicyDeniedError,
    );
    expect(await container.policyEngine.isAllowed(check)).toBe(false);
  });

  it('allow: con policy explícita que cubre environment, method y path', async () => {
    await container.policyEngine.upsertPolicy({
      clientId: check.clientId,
      serviceId: check.serviceId,
      environments: ['staging', 'production'],
      methods: ['POST'],
      paths: ['/v1/responses', '/v1/embeddings'],
    });

    await expect(container.policyEngine.assertAllowed(check)).resolves.toBeUndefined();
    expect(await container.policyEngine.isAllowed(check)).toBe(true);
  });

  it('deny: environment no listado', async () => {
    await container.policyEngine.upsertPolicy({
      clientId: check.clientId,
      serviceId: check.serviceId,
      environments: ['production'],
      methods: ['POST'],
      paths: ['/v1/responses'],
    });

    await expect(container.policyEngine.assertAllowed(check)).rejects.toThrow(
      /environment not allowed/,
    );
  });

  it('deny: method no listado (case-insensitive)', async () => {
    await container.policyEngine.upsertPolicy({
      clientId: check.clientId,
      serviceId: check.serviceId,
      environments: ['staging'],
      methods: ['GET'],
      paths: ['/v1/responses'],
    });

    await expect(container.policyEngine.assertAllowed(check)).rejects.toThrow(
      /method not allowed/,
    );
  });

  it('deny: path no listado', async () => {
    await container.policyEngine.upsertPolicy({
      clientId: check.clientId,
      serviceId: check.serviceId,
      environments: ['staging'],
      methods: ['POST'],
      paths: ['/v1/embeddings'],
    });

    await expect(container.policyEngine.assertAllowed(check)).rejects.toThrow(/path not allowed/);
  });

  it('wildcards: "*" y prefijos "/v1/*"', async () => {
    await container.policyEngine.upsertPolicy({
      clientId: check.clientId,
      serviceId: check.serviceId,
      environments: ['*'],
      methods: ['*'],
      paths: ['/v1/*'],
    });

    expect(await container.policyEngine.isAllowed({ ...check, method: 'DELETE' })).toBe(true);
    expect(
      await container.policyEngine.isAllowed({ ...check, environment: 'cualquiera' }),
    ).toBe(true);
    expect(await container.policyEngine.isAllowed({ ...check, path: '/v1/chat/completions' })).toBe(
      true,
    );
    expect(await container.policyEngine.isAllowed({ ...check, path: '/admin/models' })).toBe(false);
  });

  it('upsert sobre el mismo (client, service) reemplaza la policy', async () => {
    await container.policyEngine.upsertPolicy({
      clientId: check.clientId,
      serviceId: check.serviceId,
      environments: ['staging'],
      methods: ['GET'],
      paths: ['/v1/models'],
    });
    await container.policyEngine.upsertPolicy({
      clientId: check.clientId,
      serviceId: check.serviceId,
      environments: ['production'],
      methods: ['POST'],
      paths: ['/v1/responses'],
    });

    const policies = await container.policyEngine.listByClient(check.clientId);
    expect(policies).toHaveLength(1);
    expect(policies[0].environments).toEqual(['production']);
  });
});
