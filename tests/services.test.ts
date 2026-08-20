import { beforeEach, describe, expect, it } from 'vitest';
import { createContainer, type AppContainer } from '../src/bootstrap.js';
import { ConflictError, ServiceNotFoundError } from '../src/core/errors/index.js';

const env: NodeJS.ProcessEnv = {
  NODE_ENV: 'test',
  DATABASE_URL: ':memory:',
  LLAVERO_MASTER_KEY: 'a'.repeat(64),
  LOG_LEVEL: 'silent',
};

describe('ServiceManager + EnvironmentManager + AliasManager', () => {
  let container: AppContainer;

  beforeEach(async () => {
    container = await createContainer({ env });
  });

  it('crea y recupera un service por slug', async () => {
    const created = await container.serviceManager.create({
      name: 'OpenAI',
      slug: 'openai',
      baseUrl: 'https://api.openai.com',
      authDriver: 'bearer',
    });

    const found = await container.serviceManager.getBySlug('openai');
    expect(found.id).toBe(created.id);
    expect(found.baseUrl).toBe('https://api.openai.com');
  });

  it('rechaza slug duplicado con ConflictError', async () => {
    await container.serviceManager.create({
      name: 'OpenAI',
      slug: 'openai',
      baseUrl: 'https://api.openai.com',
      authDriver: 'bearer',
    });

    await expect(
      container.serviceManager.create({
        name: 'Otro',
        slug: 'openai',
        baseUrl: 'https://example.com',
        authDriver: 'bearer',
      }),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it('lanza ServiceNotFoundError con slug inexistente', async () => {
    await expect(container.serviceManager.getBySlug('nope')).rejects.toBeInstanceOf(
      ServiceNotFoundError,
    );
  });

  it('crea environments con nombres personalizados y los lista', async () => {
    const service = await container.serviceManager.create({
      name: 'OpenAI',
      slug: 'openai',
      baseUrl: 'https://api.openai.com',
      authDriver: 'bearer',
    });

    await container.environmentManager.create({ serviceId: service.id, name: 'qa-interno' });
    await container.environmentManager.create({ serviceId: service.id, name: 'production' });

    const list = await container.environmentManager.listByService(service.id);
    expect(list.map((e) => e.name).sort()).toEqual(['production', 'qa-interno']);
  });

  it('un alias resuelve a su service y environment, y puede reapuntarse', async () => {
    const service = await container.serviceManager.create({
      name: 'OpenAI',
      slug: 'openai',
      baseUrl: 'https://api.openai.com',
      authDriver: 'bearer',
    });
    const staging = await container.environmentManager.create({
      serviceId: service.id,
      name: 'staging',
    });
    const production = await container.environmentManager.create({
      serviceId: service.id,
      name: 'production',
    });

    await container.aliasManager.create('openai-current', service.id, staging.id);

    const resolved = await container.aliasManager.resolve('openai-current');
    expect(resolved.service.slug).toBe('openai');
    expect(resolved.environment.name).toBe('staging');

    await container.aliasManager.updateTarget('openai-current', service.id, production.id);
    const repointed = await container.aliasManager.resolve('openai-current');
    expect(repointed.environment.name).toBe('production');
  });
});
