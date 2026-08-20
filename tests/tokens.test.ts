import { beforeEach, describe, expect, it } from 'vitest';
import { createContainer, type AppContainer } from '../src/bootstrap.js';
import { ConflictError, InvalidClientTokenError } from '../src/core/errors/index.js';

const env: NodeJS.ProcessEnv = {
  NODE_ENV: 'test',
  DATABASE_URL: ':memory:',
  LLAVERO_MASTER_KEY: 'a'.repeat(64),
  LOG_LEVEL: 'silent',
};

describe('ClientManager + TokenManager', () => {
  let container: AppContainer;
  let clientId: string;

  beforeEach(async () => {
    container = await createContainer({ env });
    const client = await container.clientManager.create({ name: 'excemedis-backend' });
    clientId = client.id;
  });

  it('rechaza nombres de client duplicados', async () => {
    await expect(container.clientManager.create({ name: 'excemedis-backend' })).rejects.toBeInstanceOf(
      ConflictError,
    );
  });

  it('crea token llv_* y lo muestra completo una sola vez', async () => {
    const created = await container.tokenManager.create(clientId, { environment: 'stg' });

    expect(created.token).toMatch(/^llv_stg_[A-Za-z0-9_-]{32}$/);
    expect(created.prefix).toBe(created.token.slice(0, 12));

    // En DB no existe el token plano, solo su hash.
    const listed = await container.tokenManager.listByClient(clientId);
    expect(listed).toHaveLength(1);
    expect(JSON.stringify(listed[0])).not.toContain(created.token);
    expect(listed[0]).not.toHaveProperty('hash');
  });

  it('valida un token correcto y devuelve el client', async () => {
    const created = await container.tokenManager.create(clientId);

    const auth = await container.tokenManager.validate(created.token);
    expect(auth.client.name).toBe('excemedis-backend');
    expect(auth.token.prefix).toBe(created.prefix);
  });

  it('rechaza token inexistente o mal formado', async () => {
    await expect(container.tokenManager.validate('llv_dev_noexiste')).rejects.toBeInstanceOf(
      InvalidClientTokenError,
    );
    await expect(container.tokenManager.validate('basura')).rejects.toBeInstanceOf(
      InvalidClientTokenError,
    );
  });

  it('rechaza token revocado', async () => {
    const created = await container.tokenManager.create(clientId);
    await container.tokenManager.revoke(created.id);

    await expect(container.tokenManager.validate(created.token)).rejects.toBeInstanceOf(
      InvalidClientTokenError,
    );
  });

  it('rechaza token expirado', async () => {
    const created = await container.tokenManager.create(clientId, {
      expiresAt: new Date(Date.now() - 1000),
    });

    await expect(container.tokenManager.validate(created.token)).rejects.toBeInstanceOf(
      InvalidClientTokenError,
    );
  });

  it('rechaza token de client deshabilitado', async () => {
    const created = await container.tokenManager.create(clientId);
    await container.clientManager.setEnabled(clientId, false);

    await expect(container.tokenManager.validate(created.token)).rejects.toBeInstanceOf(
      InvalidClientTokenError,
    );
  });
});
