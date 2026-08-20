import type { Readable } from 'node:stream';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { AuthDriverRegistry } from '../auth-drivers/AuthDriverRegistry.js';
import type { AuditService } from '../audit/AuditService.js';
import type { TokenManager } from '../clients/TokenManager.js';
import {
  CredentialNotFoundError,
  InvalidClientTokenError,
  ServiceNotFoundError,
} from '../core/errors/index.js';
import type { CredentialManager } from '../credentials/CredentialManager.js';
import type { PluginManager } from '../plugins/PluginManager.js';
import type { PolicyEngine } from '../policies/PolicyEngine.js';
import type { GatewayContext } from './GatewayContext.js';
import type { HeaderSanitizer } from './HeaderSanitizer.js';
import type { RouteResolver } from './RouteResolver.js';
import { buildUpstreamUrl } from './UpstreamUrlBuilder.js';
import type { UpstreamClient } from './UpstreamClient.js';

const METHODS_WITHOUT_BODY = new Set(['GET', 'HEAD']);

/**
 * Data plane: reverse proxy credential-aware.
 *
 * Flujo:
 * client token → autenticación → policy → service → environment/alias
 * → credential → auth driver → upstream → streaming de vuelta → auditoría.
 *
 * Trabaja únicamente contra interfaces; no conoce SQLite, AES ni drivers concretos.
 */
export class HttpGateway {
  constructor(
    private readonly tokenManager: TokenManager,
    private readonly routeResolver: RouteResolver,
    private readonly policyEngine: PolicyEngine,
    private readonly credentialManager: CredentialManager,
    private readonly driverRegistry: AuthDriverRegistry,
    private readonly headerSanitizer: HeaderSanitizer,
    private readonly upstreamClient: UpstreamClient,
    private readonly auditService: AuditService,
    private readonly pluginManager: PluginManager,
  ) {}

  async handle(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const startedAt = Date.now();
    const params = request.params as { serviceRef: string; '*'?: string };
    const serviceRef = params.serviceRef;
    const path = `/${params['*'] ?? ''}`;
    const method = request.method;

    // Datos de auditoría: se rellenan conforme avanza el flujo.
    const audit: Parameters<AuditService['record']>[0] = { method, path };
    let context: GatewayContext | null = null;

    try {
      // 1. Autenticación del consumidor (token llv_*)
      const rawToken = HttpGateway.extractToken(request.headers.authorization);
      const { client } = await this.tokenManager.validate(rawToken);
      audit.clientId = client.id;
      audit.clientName = client.name;

      // 2. Resolución de ruta: alias o slug + x-llavero-env
      const environmentName = request.headers['x-llavero-env'];
      const { service, environment } = await this.routeResolver.resolve(
        serviceRef,
        typeof environmentName === 'string' ? environmentName : undefined,
      );
      if (!service.enabled) {
        throw new ServiceNotFoundError(serviceRef);
      }
      audit.serviceSlug = service.slug;
      audit.environment = environment.name;

      // 3. Policy (deny by default)
      await this.policyEngine.assertAllowed({
        clientId: client.id,
        serviceId: service.id,
        environment: environment.name,
        method,
        path,
      });

      // Contexto para plugins (requiere auth + resolución completados)
      context = {
        requestId: request.id,
        client,
        service,
        environment,
        method,
        path,
        headers: this.headerSanitizer.sanitizeRequest(request.headers),
        startedAt,
      };
      await this.pluginManager.runBeforeRequest(context);

      // 4. Credencial cifrada → descifrada en memoria
      if (!environment.credentialId) {
        throw new CredentialNotFoundError(`environment ${service.slug}/${environment.name}`);
      }
      const { credential, secret } = await this.credentialManager.getDecryptedById(
        environment.credentialId,
      );
      audit.credentialVersion = credential.version;

      // 5. Construcción del request upstream (SSRF guard + sanitizado)
      const querystring = HttpGateway.extractQuerystring(request.raw.url);
      const url = buildUpstreamUrl(service.baseUrl, path + querystring);
      const body = METHODS_WITHOUT_BODY.has(method)
        ? undefined
        : (request.body as Readable | undefined);

      // 6. Driver de autenticación
      const driver = this.driverRegistry.get(service.authDriver);
      const prepared = await driver.prepare({
        service,
        credential: secret,
        request: { method, url, headers: context.headers, body: body ?? null },
      });

      // 7. Upstream (sin seguir redirects)
      const upstream = await this.upstreamClient.request(prepared.request);

      // 8. Streaming de vuelta al cliente
      const responseHeaders = this.headerSanitizer.sanitizeResponse(upstream.headers);
      audit.statusCode = upstream.statusCode;
      context.statusCode = upstream.statusCode;
      reply.code(upstream.statusCode).headers(responseHeaders);
      await reply.send(upstream.body);
      await this.pluginManager.runAfterRequest(context);
    } catch (error) {
      const err = error instanceof Error ? error : new Error(String(error));
      audit.error = err.message;
      audit.statusCode =
        error && typeof error === 'object' && 'statusCode' in error
          ? (error.statusCode as number)
          : 500;
      if (context) {
        context.statusCode = audit.statusCode;
        await this.pluginManager.runOnError(context, err);
      }
      throw error;
    } finally {
      audit.latencyMs = Date.now() - startedAt;
      await this.auditService.record(audit);
    }
  }

  private static extractToken(authorization: string | undefined): string {
    if (!authorization || !authorization.startsWith('Bearer ')) {
      throw new InvalidClientTokenError();
    }
    return authorization.slice('Bearer '.length).trim();
  }

  /** Preserva el querystring original con su encoding exacto. */
  private static extractQuerystring(rawUrl: string | undefined): string {
    if (!rawUrl) return '';
    const index = rawUrl.indexOf('?');
    return index === -1 ? '' : rawUrl.slice(index);
  }
}
