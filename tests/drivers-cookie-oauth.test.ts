import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AuthDriverContext } from '../src/auth-drivers/AuthDriver.js';
import { CookieAuthDriver } from '../src/auth-drivers/CookieAuthDriver.js';
import { OAuth2AuthDriver } from '../src/auth-drivers/OAuth2AuthDriver.js';
import { UpstreamError } from '../src/core/errors/index.js';
import type { Service } from '../src/database/schema/index.js';

const baseService: Service = {
  id: 'svc-1',
  name: 'Vendor',
  slug: 'vendor',
  baseUrl: 'https://vendor.example.com',
  authDriver: 'oauth2',
  driverConfig: null,
  enabled: true,
  createdAt: new Date(),
  updatedAt: new Date(),
};

function makeContext(overrides: Partial<AuthDriverContext> = {}): AuthDriverContext {
  return {
    service: baseService,
    credential: { cookie: 'session=abc123' },
    request: {
      method: 'GET',
      url: new URL('https://vendor.example.com/data'),
      headers: { 'content-type': 'application/json' },
      body: null,
    },
    ...overrides,
  };
}

describe('CookieAuthDriver', () => {
  it('inyecta el header Cookie', async () => {
    const driver = new CookieAuthDriver();
    const result = await driver.prepare(makeContext());
    expect(result.request.headers['Cookie']).toBe('session=abc123');
  });
});

describe('OAuth2AuthDriver', () => {
  interface TokenServer {
    url: string;
    calls: number;
    close: () => Promise<void>;
  }

  let server: Server;
  let tokenCalls: number;
  let statusCode: number;

  const setup = async (expiresIn: number): Promise<TokenServer> => {
    tokenCalls = 0;
    statusCode = 200;
    server = createServer((_req, res) => {
      tokenCalls++;
      res.writeHead(statusCode, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ access_token: `at-${tokenCalls}`, expires_in: expiresIn }));
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    return {
      url: `http://127.0.0.1:${port}`,
      get calls() {
        return tokenCalls;
      },
      close: () => new Promise<void>((resolve) => server.close(resolve)),
    };
  };

  let tokenServer: TokenServer;

  beforeEach(async () => {
    tokenServer = await setup(3600);
  });

  afterEach(async () => {
    await tokenServer.close();
  });

  const credential = (endpoint: string) => ({
    clientId: 'cid',
    clientSecret: 'secret',
    refreshToken: 'rt',
    tokenEndpoint: endpoint,
  });

  it('obtiene un access token y lo usa como Bearer', async () => {
    const driver = new OAuth2AuthDriver();
    const result = await driver.prepare(makeContext({ credential: credential(tokenServer.url) }));

    expect(result.request.headers['Authorization']).toBe('Bearer at-1');
    expect(tokenServer.calls).toBe(1);
  });

  it('cachea el access token mientras no expire', async () => {
    const driver = new OAuth2AuthDriver();
    const cred = credential(tokenServer.url);

    const first = await driver.prepare(makeContext({ credential: cred }));
    const second = await driver.prepare(makeContext({ credential: cred }));

    expect(tokenServer.calls).toBe(1);
    expect(second.request.headers['Authorization']).toBe(
      first.request.headers['Authorization'],
    );
  });

  it('renueva el token cuando expira', async () => {
    await tokenServer.close();
    tokenServer = await setup(0); // expira inmediatamente

    const driver = new OAuth2AuthDriver();
    const cred = credential(tokenServer.url);

    const first = await driver.prepare(makeContext({ credential: cred }));
    const second = await driver.prepare(makeContext({ credential: cred }));

    expect(tokenServer.calls).toBeGreaterThanOrEqual(2);
    expect(second.request.headers['Authorization']).not.toBe(
      first.request.headers['Authorization'],
    );
  });

  it('falla con UpstreamError si el token endpoint responde error', async () => {
    await tokenServer.close();
    tokenServer = await setup(3600);
    statusCode = 500;

    const driver = new OAuth2AuthDriver();
    await expect(
      driver.prepare(makeContext({ credential: credential(tokenServer.url) })),
    ).rejects.toMatchObject({ code: 'UPSTREAM_ERROR' });
  });

  it('credencial incompleta → error de validación', async () => {
    const driver = new OAuth2AuthDriver();
    await expect(driver.prepare(makeContext({ credential: { clientId: 'x' } }))).rejects.toThrow(
      /Invalid credential material/,
    );
  });

  it('UpstreamError se distingue de otros errores', () => {
    expect(new UpstreamError('x').statusCode).toBe(502);
  });
});
