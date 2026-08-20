import { createHash, createHmac } from 'node:crypto';
import type { Readable } from 'node:stream';
import { z } from 'zod';
import { parseDriverData, type AuthDriver, type AuthDriverContext, type AuthDriverResult } from './AuthDriver.js';

const credentialSchema = z.object({
  accessKeyId: z.string().min(1),
  secretAccessKey: z.string().min(1),
  region: z.string().min(1),
  service: z.string().min(1),
});

const configSchema = z.object({
  /** Header x-amz-content-sha256 firmado (requerido por S3; desactivable para otros servicios). */
  signContentHash: z.boolean().default(true),
});

const ALGORITHM = 'AWS4-HMAC-SHA256';

/**
 * AWS Signature Version 4, genérico (S3, SES, SQS, SNS, DynamoDB...).
 *
 * Credential: { accessKeyId, secretAccessKey, region, service }
 *
 * Limitación MVP: el body se bufferiza para computar el hash del payload.
 * Para subidas muy grandes a S3 convendría implementar
 * STREAMING-AWS4-HMAC-SHA256-PAYLOAD en una versión posterior.
 */
export class AwsSigV4AuthDriver implements AuthDriver {
  readonly name = 'aws-sigv4';

  constructor(private readonly now: () => Date = () => new Date()) {}

  async prepare(context: AuthDriverContext): Promise<AuthDriverResult> {
    const credential = parseDriverData(credentialSchema, context.credential, this.name);
    const config = parseDriverData(configSchema, context.service.driverConfig, this.name);

    const body = await AwsSigV4AuthDriver.readBody(context.request.body);
    const payloadHash = AwsSigV4AuthDriver.sha256Hex(body);

    const amzDate = AwsSigV4AuthDriver.amzDate(this.now());
    const shortDate = amzDate.slice(0, 8);

    const headers: Record<string, string> = { ...context.request.headers };
    headers['host'] = context.request.url.host;
    headers['x-amz-date'] = amzDate;
    if (config.signContentHash) {
      headers['x-amz-content-sha256'] = payloadHash;
    }

    const canonical = AwsSigV4AuthDriver.canonicalRequest(
      context.request.method,
      context.request.url,
      headers,
      payloadHash,
    );

    const scope = `${shortDate}/${credential.region}/${credential.service}/aws4_request`;
    const stringToSign = `${ALGORITHM}\n${amzDate}\n${scope}\n${AwsSigV4AuthDriver.sha256Hex(canonical.canonicalRequest)}`;
    const signingKey = AwsSigV4AuthDriver.deriveSigningKey(
      credential.secretAccessKey,
      shortDate,
      credential.region,
      credential.service,
    );
    const signature = createHmac('sha256', signingKey).update(stringToSign).digest('hex');

    headers['Authorization'] =
      `${ALGORITHM} Credential=${credential.accessKeyId}/${scope}, ` +
      `SignedHeaders=${canonical.signedHeaders}, Signature=${signature}`;

    return {
      request: {
        ...context.request,
        headers,
        body: body.length > 0 ? body : null,
      },
    };
  }

  private static canonicalRequest(
    method: string,
    url: URL,
    headers: Record<string, string>,
    payloadHash: string,
  ): { canonicalRequest: string; signedHeaders: string } {
    const headerEntries = Object.entries(headers)
      .map(([name, value]) => [name.toLowerCase(), value.trim().replace(/\s+/g, ' ')] as const)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

    const canonicalHeaders = headerEntries.map(([name, value]) => `${name}:${value}\n`).join('');
    const signedHeaders = headerEntries.map(([name]) => name).join(';');

    const queryEntries: [string, string][] = [];
    url.searchParams.forEach((value, key) => queryEntries.push([key, value]));
    queryEntries.sort(([keyA, valueA], [keyB, valueB]) =>
      keyA === keyB ? valueA.localeCompare(valueB) : keyA.localeCompare(keyB),
    );
    const canonicalQuery = queryEntries
      .map(([key, value]) => `${AwsSigV4AuthDriver.encode(key)}=${AwsSigV4AuthDriver.encode(value)}`)
      .join('&');

    const canonicalRequest = [
      method.toUpperCase(),
      url.pathname || '/', // el path ya viene percent-encoded
      canonicalQuery,
      canonicalHeaders,
      signedHeaders,
      payloadHash,
    ].join('\n');

    return { canonicalRequest, signedHeaders };
  }

  private static deriveSigningKey(
    secretAccessKey: string,
    shortDate: string,
    region: string,
    service: string,
  ): Buffer {
    const kDate = createHmac('sha256', `AWS4${secretAccessKey}`).update(shortDate).digest();
    const kRegion = createHmac('sha256', kDate).update(region).digest();
    const kService = createHmac('sha256', kRegion).update(service).digest();
    return createHmac('sha256', kService).update('aws4_request').digest();
  }

  private static async readBody(
    body: Readable | string | Buffer | null | undefined,
  ): Promise<Buffer> {
    if (!body) return Buffer.alloc(0);
    if (Buffer.isBuffer(body)) return body;
    if (typeof body === 'string') return Buffer.from(body, 'utf8');

    const chunks: Buffer[] = [];
    for await (const chunk of body) {
      chunks.push(typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : chunk);
    }
    return Buffer.concat(chunks);
  }

  private static sha256Hex(value: Buffer | string): string {
    return createHash('sha256').update(value).digest('hex');
  }

  private static amzDate(date: Date): string {
    // YYYYMMDD'T'HHMMSS'Z'
    return date.toISOString().replace(/[-:]|\.\d{3}/g, '');
  }

  /** RFC 3986 estricto (AWS no admite los sin-escape de encodeURIComponent). */
  private static encode(value: string): string {
    return encodeURIComponent(value).replace(
      /[!'()*]/g,
      (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
    );
  }
}
