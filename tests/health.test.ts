import { beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { createContainer } from '../src/bootstrap.js';

const env: NodeJS.ProcessEnv = {
  NODE_ENV: 'test',
  DATABASE_URL: ':memory:',
  LLAVERO_MASTER_KEY: 'a'.repeat(64),
  LOG_LEVEL: 'silent',
};

describe('health endpoints', () => {
  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeAll(async () => {
    const container = await createContainer({ env });
    app = buildApp(container);
  });

  it('GET /health responde ok', async () => {
    const response = await app.inject({ method: 'GET', url: '/health' });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'ok' });
  });

  it('GET /ready valida db, master key y core', async () => {
    const response = await app.inject({ method: 'GET', url: '/ready' });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.status).toBe('ready');
    expect(body.checks).toEqual({ database: true, masterKey: true, core: true });
  });
});
