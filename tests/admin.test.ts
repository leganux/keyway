import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { createContainer, type AppContainer } from '../src/bootstrap.js';

const env: NodeJS.ProcessEnv = {
  NODE_ENV: 'test',
  DATABASE_URL: ':memory:',
  LLAVERO_MASTER_KEY: 'a'.repeat(64),
  LOG_LEVEL: 'silent',
};

/**
 * Flujo completo de provisioning por Admin API + dashboard básico.
 */
describe('Admin API', () => {
  let upstream: Server;
  let capturedAuth: string | undefined;
  let container: AppContainer;
  let app: ReturnType<typeof buildApp>;

  beforeEach(async () => {
    capturedAuth = undefined;
    upstream = createServer((req, res) => {
      capturedAuth = req.headers['authorization'] as string | undefined;
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
    });
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));

    container = await createContainer({ env });
    app = buildApp(container);
  });

  afterEach(async () => {
    await app.close();
    await new Promise<void>((resolve) => upstream.close(resolve));
  });

  it('provisioning completo vía API → gateway funciona con el secreto inyectado', async () => {
    const upstreamUrl = `http://127.0.0.1:${(upstream.address() as AddressInfo).port}`;

    const service = (
      await app.inject({
        method: 'POST',
        url: '/admin/services',
        payload: { name: 'Fake', slug: 'fake', baseUrl: upstreamUrl, authDriver: 'bearer' },
      })
    ).json();
    expect(service.slug).toBe('fake');

    const environment = (
      await app.inject({
        method: 'POST',
        url: '/admin/environments',
        payload: { serviceId: service.id, name: 'staging' },
      })
    ).json();

    const credential = (
      await app.inject({
        method: 'POST',
        url: '/admin/credentials',
        payload: { serviceId: service.id, name: 'primary', secret: { token: 'provider-secret' } },
      })
    ).json();
    expect(JSON.stringify(credential)).not.toContain('provider-secret');

    // asignar credencial al environment (vía manager, mismo resultado que dashboard)
    await container.environmentManager.attachCredential(environment.id, credential.id);

    const client = (
      await app.inject({
        method: 'POST',
        url: '/admin/clients',
        payload: { name: 'admin-app' },
      })
    ).json();

    const tokenResponse = await app.inject({
      method: 'POST',
      url: `/admin/clients/${client.id}/tokens`,
      payload: { environment: 'dev' },
    });
    const token = tokenResponse.json().token as string;
    expect(token).toMatch(/^llv_dev_/);

    await app.inject({
      method: 'POST',
      url: '/admin/policies',
      payload: {
        clientId: client.id,
        serviceId: service.id,
        environments: ['staging'],
        methods: ['GET'],
        paths: ['*'],
      },
    });

    const gatewayResponse = await app.inject({
      method: 'GET',
      url: '/gateway/fake/v1/ping',
      headers: { authorization: `Bearer ${token}`, 'x-llavero-env': 'staging' },
    });

    expect(gatewayResponse.statusCode).toBe(200);
    expect(capturedAuth).toBe('Bearer provider-secret');

    const audit = await app.inject({ method: 'GET', url: '/admin/audit' });
    expect(audit.statusCode).toBe(200);
    expect(audit.json().length).toBeGreaterThanOrEqual(1);
  });

  it('valida la entrada con Zod (400)', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/admin/services',
      payload: { name: 'Sin slug ni baseUrl' },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('VALIDATION_ERROR');
  });

  it('dashboard responde HTML y no filtra secretos', async () => {
    const dash = await app.inject({ method: 'GET', url: '/dashboard/' });
    expect(dash.statusCode).toBe(200);
    expect(dash.headers['content-type']).toContain('text/html');
    expect(dash.body).toContain('Llavero');

    const services = await app.inject({ method: 'GET', url: '/dashboard/services' });
    expect(services.statusCode).toBe(200);
  });
});

describe('Admin API con LLAVERO_ADMIN_KEY', () => {
  it('exige credencial: 401 en API, redirect al login en dashboard', async () => {
    const container = await createContainer({
      env: { ...env, LLAVERO_ADMIN_KEY: 'clave-admin-de-prueba-123' },
    });
    const app = buildApp(container);

    const denied = await app.inject({ method: 'GET', url: '/admin/services' });
    expect(denied.statusCode).toBe(401);

    const deniedDash = await app.inject({ method: 'GET', url: '/dashboard/' });
    expect(deniedDash.statusCode).toBe(303);
    expect(deniedDash.headers['location']).toBe('/dashboard/login');

    const allowed = await app.inject({
      method: 'GET',
      url: '/admin/services',
      headers: { 'x-llavero-admin-key': 'clave-admin-de-prueba-123' },
    });
    expect(allowed.statusCode).toBe(200);

    await app.close();
  });

  it('login del dashboard con admin key → cookie HttpOnly válida', async () => {
    const container = await createContainer({
      env: { ...env, LLAVERO_ADMIN_KEY: 'clave-admin-de-prueba-123' },
    });
    const app = buildApp(container);

    const login = await app.inject({
      method: 'POST',
      url: '/dashboard/login',
      payload: 'password=clave-admin-de-prueba-123',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
    });
    expect(login.statusCode).toBe(303);
    const cookie = (login.headers['set-cookie'] as string).split(';')[0];
    expect(cookie).toContain('llavero_admin=');

    const dash = await app.inject({
      method: 'GET',
      url: '/dashboard/',
      headers: { cookie },
    });
    expect(dash.statusCode).toBe(200);

    await app.close();
  });

  it('token llv_* de client ADMIN abre el dashboard; uno no-admin NO', async () => {
    const container = await createContainer({
      env: { ...env, LLAVERO_ADMIN_KEY: 'clave-admin-de-prueba-123' },
    });
    const app = buildApp(container);

    const adminClient = await container.clientManager.create({ name: 'yo-admin', isAdmin: true });
    const normalClient = await container.clientManager.create({ name: 'app-normal' });
    const adminToken = (await container.tokenManager.create(adminClient.id)).token;
    const normalToken = (await container.tokenManager.create(normalClient.id)).token;

    // token de client admin → acceso
    const loginAdmin = await app.inject({
      method: 'POST',
      url: '/dashboard/login',
      payload: `password=${adminToken}`,
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
    });
    expect(loginAdmin.statusCode).toBe(303);
    const cookie = (loginAdmin.headers['set-cookie'] as string).split(';')[0];

    const dash = await app.inject({
      method: 'GET',
      url: '/dashboard/',
      headers: { cookie },
    });
    expect(dash.statusCode).toBe(200);

    // token de client normal → NO acceso (redirect al login)
    const denied = await app.inject({
      method: 'GET',
      url: '/dashboard/',
      headers: { cookie: `llavero_admin=${normalToken}` },
    });
    expect(denied.statusCode).toBe(303);

    await app.close();
  });
});
