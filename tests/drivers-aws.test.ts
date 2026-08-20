import { createHash, createHmac } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AuthDriverContext } from '../src/auth-drivers/AuthDriver.js';
import { AwsSigV4AuthDriver } from '../src/auth-drivers/AwsSigV4AuthDriver.js';
import { createContainer } from '../src/bootstrap.js';
import { InvalidCredentialError } from '../src/core/errors/index.js';
import type { Service } from '../src/database/schema/index.js';

const FIXED_NOW = new Date('2015-08-30T12:36:00.000Z');

const baseService: Service = {
  id: 'svc-aws',
  name: 'Amazon S3',
  slug: 'aws-s3',
  baseUrl: 'https://s3.amazonaws.com',
  authDriver: 'aws-sigv4',
  driverConfig: null,
  enabled: true,
  createdAt: new Date(),
  updatedAt: new Date(),
};

const credential = {
  accessKeyId: 'AKIDEXAMPLE',
  secretAccessKey: 'wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY',
  region: 'us-east-1',
  service: 's3',
};

function makeContext(overrides: Partial<AuthDriverContext> = {}): AuthDriverContext {
  return {
    service: baseService,
    credential,
    request: {
      method: 'PUT',
      url: new URL('https://s3.amazonaws.com/bucket/file.txt'),
      headers: { 'content-type': 'text/plain' },
      body: 'contenido',
    },
    ...overrides,
  };
}

/**
 * Implementación de referencia (independiente del driver) para verificar
 * que la firma generada es correcta y no solo "consistente consigo misma".
 */
function referenceSignature(
  method: string,
  url: URL,
  headers: Record<string, string>,
  payloadHash: string,
  secretAccessKey: string,
  region: string,
  service: string,
  amzDate: string,
): string {
  const entries = Object.entries(headers)
    .map(([k, v]) => [k.toLowerCase(), v.trim().replace(/\s+/g, ' ')] as const)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const canonicalHeaders = entries.map(([k, v]) => `${k}:${v}\n`).join('');
  const signedHeaders = entries.map(([k]) => k).join(';');
  const canonicalRequest = [
    method,
    url.pathname,
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');
  const scope = `${amzDate.slice(0, 8)}/${region}/${service}/aws4_request`;
  const stringToSign = `AWS4-HMAC-SHA256\n${amzDate}\n${scope}\n${createHash('sha256').update(canonicalRequest).digest('hex')}`;
  const kDate = createHmac('sha256', `AWS4${secretAccessKey}`).update(scope.slice(0, 8)).digest();
  const kRegion = createHmac('sha256', kDate).update(region).digest();
  const kService = createHmac('sha256', kRegion).update(service).digest();
  const kSigning = createHmac('sha256', kService).update('aws4_request').digest();
  return createHmac('sha256', kSigning).update(stringToSign).digest('hex');
}

describe('AwsSigV4AuthDriver', () => {
  it('firma deterministamente (consistente) con reloj fijo', async () => {
    const driver = new AwsSigV4AuthDriver(() => FIXED_NOW);

    const first = await driver.prepare(makeContext());
    const second = await driver.prepare(makeContext());

    const auth1 = first.request.headers['Authorization'] as string;
    const auth2 = second.request.headers['Authorization'] as string;

    expect(auth1).toBe(auth2);
    expect(auth1).toMatch(/^AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE\/20150830\/us-east-1\/s3\/aws4_request, SignedHeaders=.+;x-amz-date(;x-amz-content-sha256)?, Signature=[0-9a-f]{64}$/);
    expect(first.request.headers['x-amz-date']).toBe('20150830T123600Z');
    expect(first.request.headers['x-amz-content-sha256']).toBe(
      createHash('sha256').update('contenido').digest('hex'),
    );
  });

  it('la firma coincide con una implementación de referencia independiente', async () => {
    const driver = new AwsSigV4AuthDriver(() => FIXED_NOW);
    const context = makeContext({
      request: {
        method: 'GET',
        url: new URL('https://s3.amazonaws.com/bucket/file.txt'),
        headers: { host: 's3.amazonaws.com' },
        body: null,
      },
    });

    const result = await driver.prepare(context);
    const auth = result.request.headers['Authorization'] as string;
    const signature = auth.match(/Signature=([0-9a-f]{64})/)?.[1];

    const expectedSignature = referenceSignature(
      'GET',
      new URL('https://s3.amazonaws.com/bucket/file.txt'),
      {
        host: 's3.amazonaws.com',
        'x-amz-date': '20150830T123600Z',
        'x-amz-content-sha256': createHash('sha256').update('').digest('hex'),
      },
      createHash('sha256').update('').digest('hex'),
      credential.secretAccessKey,
      'us-east-1',
      's3',
      '20150830T123600Z',
    );

    expect(signature).toBe(expectedSignature);
  });

  it('rechaza credential incompleta', async () => {
    const driver = new AwsSigV4AuthDriver();
    await expect(
      driver.prepare(makeContext({ credential: { accessKeyId: 'x' } })),
    ).rejects.toBeInstanceOf(InvalidCredentialError);
  });

  it('no muta el contexto original', async () => {
    const driver = new AwsSigV4AuthDriver(() => FIXED_NOW);
    const context = makeContext();

    await driver.prepare(context);

    expect(context.request.headers['Authorization']).toBeUndefined();
    expect(context.request.headers['x-amz-date']).toBeUndefined();
  });
});

/**
 * E2E: PUT Object a través del gateway con un "S3" fake.
 * El upstream valida que la firma llega completa; el cliente recibe el 201.
 */
describe('AwsSigV4AuthDriver E2E (S3 fake)', () => {
  const env: NodeJS.ProcessEnv = {
    NODE_ENV: 'test',
    DATABASE_URL: ':memory:',
    LLAVERO_MASTER_KEY: 'a'.repeat(64),
    LOG_LEVEL: 'silent',
  };

  let upstream: Server;
  let capturedAuth: string | undefined;

  afterEach(async () => {
    await new Promise<void>((resolve) => upstream.close(resolve));
  });

  it('PUT Object firmado end-to-end', async () => {
    upstream = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => {
        capturedAuth = req.headers['authorization'] as string | undefined;
        const ok =
          capturedAuth?.startsWith('AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE/') &&
          typeof req.headers['x-amz-date'] === 'string' &&
          req.headers['x-amz-content-sha256'] ===
            createHash('sha256').update(Buffer.concat(chunks)).digest('hex');
        res.writeHead(ok ? 201 : 400, { 'content-type': 'application/xml' });
        res.end(ok ? '<Created/>' : '<BadSignature/>');
      });
    });
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    const upstreamUrl = `http://127.0.0.1:${(upstream.address() as AddressInfo).port}`;

    const container = await createContainer({ env });
    const service = await container.serviceManager.create({
      name: 'Amazon S3',
      slug: 'aws-s3',
      baseUrl: upstreamUrl,
      authDriver: 'aws-sigv4',
    });
    const environment = await container.environmentManager.create({
      serviceId: service.id,
      name: 'production',
    });
    const credentialRow = await container.credentialManager.create({
      serviceId: service.id,
      name: 'primary',
      secret: credential,
    });
    await container.environmentManager.attachCredential(environment.id, credentialRow.id);
    const client = await container.clientManager.create({ name: 'etl-app' });
    const token = (await container.tokenManager.create(client.id)).token;
    await container.policyEngine.upsertPolicy({
      clientId: client.id,
      serviceId: service.id,
      environments: ['production'],
      methods: ['PUT'],
      paths: ['/bucket/*'],
    });

    const app = buildApp(container);
    const response = await app.inject({
      method: 'PUT',
      url: '/gateway/aws-s3/bucket/file.txt',
      headers: {
        authorization: `Bearer ${token}`,
        'x-llavero-env': 'production',
        'content-type': 'text/plain',
      },
      payload: 'contenido del archivo',
    });
    await app.close();

    expect(response.statusCode).toBe(201);
    expect(response.body).toBe('<Created/>');
    expect(capturedAuth).toContain('SignedHeaders=');
    expect(capturedAuth).toContain('/us-east-1/s3/aws4_request');
  });
});
