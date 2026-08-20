import { describe, expect, it } from 'vitest';
import type { AuthDriverContext } from '../src/auth-drivers/AuthDriver.js';
import { ApiKeyAuthDriver } from '../src/auth-drivers/ApiKeyAuthDriver.js';
import { BasicAuthDriver } from '../src/auth-drivers/BasicAuthDriver.js';
import { BearerAuthDriver } from '../src/auth-drivers/BearerAuthDriver.js';
import { InvalidCredentialError } from '../src/core/errors/index.js';
import type { Service } from '../src/database/schema/index.js';

function makeContext(overrides: Partial<AuthDriverContext> = {}): AuthDriverContext {
  const service = {
    id: 'svc-1',
    name: 'OpenAI',
    slug: 'openai',
    baseUrl: 'https://api.openai.com',
    authDriver: 'bearer',
    driverConfig: null,
    enabled: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  } satisfies Service;

  return {
    service,
    credential: { token: 'sk-real-secret' },
    request: {
      method: 'POST',
      url: new URL('https://api.openai.com/v1/responses'),
      headers: { 'content-type': 'application/json' },
    },
    ...overrides,
  };
}

describe('BearerAuthDriver', () => {
  it('genera Authorization: Bearer <token>', async () => {
    const driver = new BearerAuthDriver();
    const result = await driver.prepare(makeContext());

    expect(result.request.headers['Authorization']).toBe('Bearer sk-real-secret');
    expect(result.request.headers['content-type']).toBe('application/json');
    // no muta el request original
    expect(result.request.headers).not.toBe(makeContext().request.headers);
  });

  it('respeta header y prefix personalizados', async () => {
    const driver = new BearerAuthDriver();
    const context = makeContext();
    context.service = { ...context.service, driverConfig: { header: 'X-Token', prefix: 'Token ' } };

    const result = await driver.prepare(context);
    expect(result.request.headers['X-Token']).toBe('Token sk-real-secret');
    expect(result.request.headers['Authorization']).toBeUndefined();
  });

  it('rechaza credential sin token', async () => {
    const driver = new BearerAuthDriver();
    await expect(driver.prepare(makeContext({ credential: { user: 'x' } }))).rejects.toBeInstanceOf(
      InvalidCredentialError,
    );
  });
});

describe('ApiKeyAuthDriver', () => {
  const credential = { apiKey: 'mi-api-key' };

  it('inyecta X-API-Key en header por defecto', async () => {
    const driver = new ApiKeyAuthDriver();
    const result = await driver.prepare(makeContext({ credential }));

    expect(result.request.headers['X-API-Key']).toBe('mi-api-key');
  });

  it('soporta header personalizado', async () => {
    const driver = new ApiKeyAuthDriver();
    const context = makeContext({ credential });
    context.service = { ...context.service, driverConfig: { name: 'X-Custom-Key' } };

    const result = await driver.prepare(context);
    expect(result.request.headers['X-Custom-Key']).toBe('mi-api-key');
  });

  it('soporta location query sin mutar la URL original', async () => {
    const driver = new ApiKeyAuthDriver();
    const context = makeContext({ credential });
    context.service = {
      ...context.service,
      driverConfig: { location: 'query', name: 'api_key' },
    };
    const originalUrl = context.request.url.toString();

    const result = await driver.prepare(context);
    expect(result.request.url.searchParams.get('api_key')).toBe('mi-api-key');
    expect(context.request.url.toString()).toBe(originalUrl);
  });
});

describe('BasicAuthDriver', () => {
  it('genera Authorization: Basic base64(username:password)', async () => {
    const driver = new BasicAuthDriver();
    const result = await driver.prepare(
      makeContext({ credential: { username: 'user', password: 'pass' } }),
    );

    expect(result.request.headers['Authorization']).toBe(
      `Basic ${Buffer.from('user:pass').toString('base64')}`,
    );
  });

  it('rechaza credential incompleta', async () => {
    const driver = new BasicAuthDriver();
    await expect(
      driver.prepare(makeContext({ credential: { username: 'user' } })),
    ).rejects.toBeInstanceOf(InvalidCredentialError);
  });
});
