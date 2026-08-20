import { beforeEach, describe, expect, it } from 'vitest';
import { createContainer, type AppContainer } from '../src/bootstrap.js';
import { CredentialNotFoundError } from '../src/core/errors/index.js';
import type { CredentialSummary } from '../src/credentials/CredentialManager.js';

const env: NodeJS.ProcessEnv = {
  NODE_ENV: 'test',
  DATABASE_URL: ':memory:',
  LLAVERO_MASTER_KEY: 'a'.repeat(64),
  LOG_LEVEL: 'silent',
};

describe('CredentialManager', () => {
  let container: AppContainer;
  let serviceId: string;

  beforeEach(async () => {
    container = await createContainer({ env });
    const service = await container.serviceManager.create({
      name: 'OpenAI',
      slug: 'openai',
      baseUrl: 'https://api.openai.com',
      authDriver: 'bearer',
    });
    serviceId = service.id;
  });

  it('almacena cifrado y nunca expone el secreto en los summaries', async () => {
    const summary = await container.credentialManager.create({
      serviceId,
      name: 'primary',
      secret: { token: 'sk-super-secret' },
    });

    expect(summary.version).toBe(1);
    expect(JSON.stringify(summary)).not.toContain('sk-super-secret');
    expect(summary).not.toHaveProperty('ciphertext');

    const raw = container.db
      .getDb()
      .query.credentials.findFirst()
      .sync();
    expect(raw?.ciphertext).toBeTruthy();
    expect(raw?.ciphertext).not.toContain('sk-super-secret');
  });

  it('getDecryptedById recupera el secreto original', async () => {
    const summary = await container.credentialManager.create({
      serviceId,
      name: 'primary',
      secret: { token: 'sk-super-secret' },
    });

    const decrypted = await container.credentialManager.getDecryptedById(summary.id);
    expect(decrypted.secret).toEqual({ token: 'sk-super-secret' });
    expect(decrypted.credential.version).toBe(1);
  });

  it('re-crear con el mismo nombre incrementa la versión y resuelve la última', async () => {
    await container.credentialManager.create({
      serviceId,
      name: 'primary',
      secret: { token: 'sk-viejo' },
    });
    const second = await container.credentialManager.create({
      serviceId,
      name: 'primary',
      secret: { token: 'sk-nuevo' },
    });
    expect(second.version).toBe(2);

    const latest = await container.credentialManager.getDecryptedByName(serviceId, 'primary');
    expect(latest.secret).toEqual({ token: 'sk-nuevo' });
    expect(latest.credential.version).toBe(2);
  });

  it('falla con CredentialNotFoundError para credencial inexistente', async () => {
    await expect(
      container.credentialManager.getDecryptedByName(serviceId, 'nope'),
    ).rejects.toBeInstanceOf(CredentialNotFoundError);
  });

  it('un environment solo acepta credenciales de su propio service', async () => {
    const other = await container.serviceManager.create({
      name: 'Stripe',
      slug: 'stripe',
      baseUrl: 'https://api.stripe.com',
      authDriver: 'bearer',
    });
    const foreignCredential: CredentialSummary = await container.credentialManager.create({
      serviceId: other.id,
      name: 'primary',
      secret: { token: 'sk-stripe' },
    });

    const environment = await container.environmentManager.create({
      serviceId,
      name: 'staging',
    });

    await expect(
      container.environmentManager.attachCredential(environment.id, foreignCredential.id),
    ).rejects.toBeInstanceOf(CredentialNotFoundError);
  });
});
