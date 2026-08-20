import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { WebSocket, WebSocketServer } from 'ws';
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

interface FakeWsUpstream {
  url: string;
  handshakes: IncomingMessage[];
  close: () => Promise<void>;
}

/** Upstream echo: devuelve cada mensaje prefijado con "echo:" */
async function startFakeWsUpstream(): Promise<FakeWsUpstream> {
  const handshakes: IncomingMessage[] = [];
  const server: Server = createServer();
  const wss = new WebSocketServer({ server });

  wss.on('connection', (ws, request) => {
    handshakes.push(request);
    ws.on('message', (data: Buffer, isBinary: boolean) => {
      ws.send(Buffer.concat([Buffer.from('echo:'), data]), { binary: isBinary });
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;

  return {
    url: `http://127.0.0.1:${port}`,
    handshakes,
    close: () =>
      new Promise<void>((resolve) => {
        for (const client of wss.clients) client.terminate();
        wss.close(() => server.close(() => resolve()));
      }),
  };
}

function connect(
  url: string,
  headers: Record<string, string> = {},
): { ws: WebSocket; opened: Promise<void> } {
  const ws = new WebSocket(url, { headers });
  const opened = new Promise<void>((resolve, reject) => {
    ws.once('open', resolve);
    ws.once('error', reject);
    ws.once('unexpected-response', (_req, res) => {
      const error = new Error(`status ${res.statusCode}`) as Error & { statusCode: number };
      error.statusCode = res.statusCode ?? 0;
      reject(error);
    });
  });
  return { ws, opened };
}

describe('WebSocketGateway', () => {
  let upstream: FakeWsUpstream;
  let container: AppContainer;
  let app: ReturnType<typeof buildApp>;
  let appPort: number;
  let token: string;

  beforeEach(async () => {
    upstream = await startFakeWsUpstream();

    container = await createContainer({ env });
    const service = await container.serviceManager.create({
      name: 'FakeWs',
      slug: 'fakews',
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
    const client = await container.clientManager.create({ name: 'ws-app' });
    token = (await container.tokenManager.create(client.id)).token;
    await container.policyEngine.upsertPolicy({
      clientId: client.id,
      serviceId: service.id,
      environments: ['staging'],
      methods: ['GET'],
      paths: ['*'],
    });

    app = buildApp(container);
    await app.listen({ port: 0, host: '127.0.0.1' });
    appPort = (app.server.address() as AddressInfo).port;
  });

  afterEach(async () => {
    await app.close();
    await upstream.close();
  });

  it('túnel transparente: handshake con driver + mensajes bidireccionales', async () => {
    const { ws, opened } = connect(`ws://127.0.0.1:${appPort}/gateway/fakews/socket`, {
      authorization: `Bearer ${token}`,
      'x-llavero-env': 'staging',
      cookie: 'session=client-cookie-no-debe-viajar',
    });
    await opened;

    // El upstream recibió el secret REAL en el handshake (no el token llv_)
    const handshake = upstream.handshakes[0];
    expect(handshake.headers['authorization']).toBe(`Bearer ${PROVIDER_SECRET}`);
    expect(handshake.headers['cookie']).toBeUndefined();

    // Texto
    ws.send('hola');
    const textReply = await new Promise<string>((resolve) =>
      ws.once('message', (data: Buffer) => resolve(data.toString())),
    );
    expect(textReply).toBe('echo:hola');

    // Binario (sin interpretación de frames)
    ws.send(Buffer.from([0x01, 0x02, 0x03]));
    const binaryReply = await new Promise<Buffer>((resolve) =>
      ws.once('message', (data: Buffer, isBinary: boolean) => {
        expect(isBinary).toBe(true);
        resolve(data);
      }),
    );
    expect(binaryReply.subarray(0, 5).toString()).toBe('echo:');
    expect([...binaryReply.subarray(5)]).toEqual([0x01, 0x02, 0x03]);

    ws.close();
  });

  it('sin token → handshake rechazado con 401', async () => {
    const { opened } = connect(`ws://127.0.0.1:${appPort}/gateway/fakews/socket`);

    await expect(opened).rejects.toMatchObject({ statusCode: 401 });
    expect(upstream.handshakes).toHaveLength(0);
  });

  it('audita la conexión con status 101', async () => {
    const { ws, opened } = connect(`ws://127.0.0.1:${appPort}/gateway/fakews/socket`, {
      authorization: `Bearer ${token}`,
      'x-llavero-env': 'staging',
    });
    await opened;
    ws.close();

    const audits = await container.db.getDb().query.auditLogs.findMany().sync();
    expect(audits).toHaveLength(1);
    expect(audits[0].statusCode).toBe(101);
    expect(audits[0].clientName).toBe('ws-app');
  });
});
