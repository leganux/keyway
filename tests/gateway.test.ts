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

const PROVIDER_SECRET = 'real-provider-secret';

interface CapturedRequest {
  method: string;
  url: string;
  headers: Record<string, string | string[] | undefined>;
  body: string;
}

interface FakeUpstream {
  url: string;
  captured: CapturedRequest[];
  handler: (request: CapturedRequest) => { status: number; headers?: Record<string, string>; body: string };
  close: () => Promise<void>;
}

async function startFakeUpstream(
  handler: FakeUpstream['handler'],
): Promise<FakeUpstream> {
  const captured: CapturedRequest[] = [];
  const server: Server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      const request: CapturedRequest = {
        method: req.method ?? '',
        url: req.url ?? '',
        headers: req.headers,
        body: Buffer.concat(chunks).toString(),
      };
      captured.push(request);
      const response = handler(request);
      res.writeHead(response.status, response.headers ?? { 'content-type': 'application/json' });
      res.end(response.body);
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;

  return {
    url: `http://127.0.0.1:${port}`,
    captured,
    handler,
    close: () => new Promise<void>((resolve) => server.close(resolve)),
  };
}

describe('HttpGateway', () => {
  let upstream: FakeUpstream;
  let container: AppContainer;
  let app: ReturnType<typeof buildApp>;
  let token: string;

  beforeEach(async () => {
    upstream = await startFakeUpstream((req) => ({
      status: 200,
      body: JSON.stringify({ ok: true, received: req.body }),
    }));

    container = await createContainer({ env });
    const service = await container.serviceManager.create({
      name: 'Fake',
      slug: 'fake',
      baseUrl: upstream.url,
      authDriver: 'bearer',
    });
    const environment = await container.environmentManager.create({
      serviceId: service.id,
      name: 'staging',
    });
    const credential = await container.credentialManager.create({
      serviceId: service.id,
      name: 'primary',
      secret: { token: PROVIDER_SECRET },
    });
    await container.environmentManager.attachCredential(environment.id, credential.id);
    const client = await container.clientManager.create({ name: 'test-app' });
    token = (await container.tokenManager.create(client.id)).token;
    await container.policyEngine.upsertPolicy({
      clientId: client.id,
      serviceId: service.id,
      environments: ['staging'],
      methods: ['*'],
      paths: ['*'],
    });

    app = buildApp(container);
  });

  afterEach(async () => {
    await app.close();
    await upstream.close();
  });

  it('hace proxy completo: secret inyectado, upstream responde, cliente recibe', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/gateway/fake/v1/test?x=1',
      headers: {
        authorization: `Bearer ${token}`,
        'x-llavero-env': 'staging',
        'content-type': 'text/plain',
        cookie: 'session=client-cookie-no-debe-viajar',
      },
      payload: 'hola upstream',
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ ok: true, received: 'hola upstream' });

    // El upstream recibió el secret REAL (Bearer driver), no el token llv_*
    const captured = upstream.captured[0];
    expect(captured.headers['authorization']).toBe(`Bearer ${PROVIDER_SECRET}`);
    expect(captured.headers['cookie']).toBeUndefined();
    expect(captured.body).toBe('hola upstream');
    expect(captured.method).toBe('POST');
    expect(captured.url).toBe('/v1/test?x=1');
  });

  it('resuelve vía alias sin necesidad de header de entorno', async () => {
    const service = await container.serviceManager.getBySlug('fake');
    const environment = await container.environmentManager.getByServiceAndName(
      service.id,
      'staging',
    );
    await container.aliasManager.create('fake-current', service.id, environment.id);

    const response = await app.inject({
      method: 'GET',
      url: '/gateway/fake-current/ping',
      headers: { authorization: `Bearer ${token}` },
    });

    expect(response.statusCode).toBe(200);
  });

  it('sin token → 401', async () => {
    const response = await app.inject({ method: 'GET', url: '/gateway/fake/x' });
    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe('INVALID_CLIENT_TOKEN');
  });

  it('token válido sin policy → 403 (deny by default)', async () => {
    const otherClient = await container.clientManager.create({ name: 'otro' });
    const otherToken = (await container.tokenManager.create(otherClient.id)).token;

    const response = await app.inject({
      method: 'GET',
      url: '/gateway/fake/x',
      headers: { authorization: `Bearer ${otherToken}`, 'x-llavero-env': 'staging' },
    });
    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe('POLICY_DENIED');
  });

  it('slug sin environment → 400', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/gateway/fake/x',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('BAD_REQUEST');
  });

  it('SSRF: path que apunta a otro host se rechaza', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/gateway/fake//evil.example.com/steal',
      headers: { authorization: `Bearer ${token}`, 'x-llavero-env': 'staging' },
    });
    expect(response.statusCode).toBe(400);
    expect(upstream.captured).toHaveLength(0);
  });

  it('registra auditoría del request', async () => {
    await app.inject({
      method: 'POST',
      url: '/gateway/fake/v1/test',
      headers: {
        authorization: `Bearer ${token}`,
        'x-llavero-env': 'staging',
        'content-type': 'text/plain',
      },
      payload: 'x',
    });

    // La auditoría es asíncrona por diseño (no bloquea el response): esperar a que se persista.
    let audits = container.db.getDb().query.auditLogs.findMany().sync();
    for (let attempts = 0; audits.length === 0 && attempts < 20; attempts++) {
      await new Promise((resolve) => setTimeout(resolve, 25));
      audits = container.db.getDb().query.auditLogs.findMany().sync();
    }

    expect(audits).toHaveLength(1);
    const audit = audits[0];
    expect(audit.clientName).toBe('test-app');
    expect(audit.serviceSlug).toBe('fake');
    expect(audit.environment).toBe('staging');
    expect(audit.method).toBe('POST');
    expect(audit.path).toBe('/v1/test');
    expect(audit.statusCode).toBe(200);
    expect(audit.credentialVersion).toBe(1);
    expect(audit.latencyMs).toBeGreaterThanOrEqual(0);
  });
});
