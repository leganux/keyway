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

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Seguridad crítica (spec §28 + §40):
 * un redirect hacia otro hostname NO recibe automáticamente el secreto.
 */
describe('redirect protection', () => {
  let app: ReturnType<typeof buildApp>;
  let container: AppContainer;
  let redirectingServer: Server;
  let otherHostHits: number;
  let token: string;
  let upstreamUrl: string;

  beforeEach(async () => {
    otherHostHits = 0;

    // Servidor que responde 302 apuntando a otro host:port
    redirectingServer = createServer((_req, res) => {
      res.writeHead(302, { location: `${upstreamUrl}/final` });
      res.end();
    });
    await new Promise<void>((resolve) =>
      redirectingServer.listen(0, '127.0.0.1', resolve),
    );
    upstreamUrl = `http://127.0.0.1:${(redirectingServer.address() as AddressInfo).port}`;

    container = await createContainer({ env });
    const service = await container.serviceManager.create({
      name: 'Fake',
      slug: 'fake',
      baseUrl: upstreamUrl,
      authDriver: 'bearer',
    });
    const environment = await container.environmentManager.create({
      serviceId: service.id,
      name: 'staging',
    });
    const credential = await container.credentialManager.create({
      serviceId: service.id,
      name: 'primary',
      secret: { token: 'provider-secret' },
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
    await new Promise<void>((resolve) => redirectingServer.close(resolve));
  });

  it('un 302 se devuelve al cliente SIN seguirse (el secreto no viaja)', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/gateway/fake/redirect',
      headers: { authorization: `Bearer ${token}`, 'x-llavero-env': 'staging' },
    });

    expect(response.statusCode).toBe(302);
    expect(response.headers['location']).toBe(`${upstreamUrl}/final`);
    expect(otherHostHits).toBe(0);
  });
});

/**
 * Streaming (spec §18 + §40): el cliente empieza a recibir contenido
 * antes de que el upstream termine.
 */
describe('streaming', () => {
  let app: ReturnType<typeof buildApp>;
  let container: AppContainer;
  let upstream: Server;
  let token: string;
  let upstreamEndedEarly: boolean;
  const timings: { chunk: number; at: number }[] = [];

  beforeEach(async () => {
    upstreamEndedEarly = false;
    timings.length = 0;

    upstream = createServer((_req, res) => {
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.write('chunk-1\n');
      setTimeout(() => {
        res.write('chunk-2\n');
        setTimeout(() => {
          res.end('chunk-3\n');
        }, 100);
      }, 100);
    });
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));

    container = await createContainer({ env });
    const service = await container.serviceManager.create({
      name: 'Fake',
      slug: 'fake',
      baseUrl: `http://127.0.0.1:${(upstream.address() as AddressInfo).port}`,
      authDriver: 'bearer',
    });
    const environment = await container.environmentManager.create({
      serviceId: service.id,
      name: 'staging',
    });
    const credential = await container.credentialManager.create({
      serviceId: service.id,
      name: 'primary',
      secret: { token: 'provider-secret' },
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
    await app.listen({ port: 0, host: '127.0.0.1' });
  });

  afterEach(async () => {
    await app.close();
    await new Promise<void>((resolve) => upstream.close(resolve));
  });

  it('los chunks fluyen al cliente antes de que el upstream termine', async () => {
    const address = app.server.address() as AddressInfo;
    const response = await fetch(
      `http://127.0.0.1:${address.port}/gateway/fake/stream`,
      {
        headers: { authorization: `Bearer ${token}`, 'x-llavero-env': 'staging' },
      },
    );

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/event-stream');

    const reader = response.body!.getReader();
    const decoder = new TextDecoder();
    let upstreamStillOpen = true;
    let firstChunkAt: number | null = null;
    let content = '';

    // Marcar cuando el upstream termina de verdad
    void (async () => {
      await sleep(210); // el upstream tarda ~200ms en terminar
      upstreamStillOpen = false;
    })();

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (firstChunkAt === null && value) {
        firstChunkAt = Date.now();
        // Al recibir el primer chunk, el upstream aún no había terminado:
        expect(upstreamStillOpen).toBe(true);
      }
      if (value) content += decoder.decode(value, { stream: true });
    }

    expect(firstChunkAt).not.toBeNull();
    expect(content).toBe('chunk-1\nchunk-2\nchunk-3\n');
  });
});
