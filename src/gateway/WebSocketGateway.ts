import type { IncomingMessage } from 'node:http';
import { randomUUID } from 'node:crypto';
import type { Duplex } from 'node:stream';
import { WebSocket, WebSocketServer } from 'ws';
import type { AuthDriverRegistry } from '../auth-drivers/AuthDriverRegistry.js';
import type { AuditService } from '../audit/AuditService.js';
import type { TokenManager } from '../clients/TokenManager.js';
import {
  CredentialNotFoundError,
  InvalidClientTokenError,
  ServiceNotFoundError,
  UpstreamError,
} from '../core/errors/index.js';
import type { CredentialManager } from '../credentials/CredentialManager.js';
import type { PluginManager } from '../plugins/PluginManager.js';
import type { PolicyEngine } from '../policies/PolicyEngine.js';
import type { GatewayContext } from './GatewayContext.js';
import type { HeaderSanitizer } from './HeaderSanitizer.js';
import type { RouteResolver } from './RouteResolver.js';
import { buildUpstreamUrl } from './UpstreamUrlBuilder.js';

/**
 * Proxy WebSocket transparente.
 *
 * Durante el handshake se ejecuta el mismo pipeline que HTTP
 * (token llv_* → policy → route → credential → driver), de modo que el
 * driver puede modificar los headers del handshake. Tras el
 * 101 Switching Protocols, se crea un túnel bidireccional transparente:
 * los mensajes se reenvían sin interpretar frames.
 */
export class WebSocketGateway {
  private readonly wss = new WebSocketServer({ noServer: true });

  constructor(
    private readonly tokenManager: TokenManager,
    private readonly routeResolver: RouteResolver,
    private readonly policyEngine: PolicyEngine,
    private readonly credentialManager: CredentialManager,
    private readonly driverRegistry: AuthDriverRegistry,
    private readonly headerSanitizer: HeaderSanitizer,
    private readonly auditService: AuditService,
    private readonly pluginManager: PluginManager,
  ) {}

  async handleUpgrade(request: IncomingMessage, socket: Duplex, head: Buffer): Promise<void> {
    const startedAt = Date.now();
    const pathInfo = WebSocketGateway.parseGatewayPath(request.url);
    const audit: Parameters<AuditService['record']>[0] = {
      method: 'GET',
      path: pathInfo?.path ?? request.url ?? '/',
    };

    try {
      if (!pathInfo) {
        throw new ServiceNotFoundError(request.url ?? 'unknown');
      }

      // 1-4. Mismo pipeline que HTTP: token → route → policy → credential
      const rawToken = WebSocketGateway.extractToken(request.headers.authorization);
      const { client } = await this.tokenManager.validate(rawToken);
      audit.clientId = client.id;
      audit.clientName = client.name;

      const environmentHeader = request.headers['x-llavero-env'];
      const { service, environment } = await this.routeResolver.resolve(
        pathInfo.serviceRef,
        typeof environmentHeader === 'string' ? environmentHeader : undefined,
      );
      if (!service.enabled) {
        throw new ServiceNotFoundError(pathInfo.serviceRef);
      }
      audit.serviceSlug = service.slug;
      audit.environment = environment.name;

      await this.policyEngine.assertAllowed({
        clientId: client.id,
        serviceId: service.id,
        environment: environment.name,
        method: 'GET', // el handshake WS es GET
        path: pathInfo.path,
      });

      // Hooks de plugins (contexto normalizado, igual que HTTP)
      const context: GatewayContext = {
        requestId: randomUUID(),
        client,
        service,
        environment,
        method: 'GET',
        path: pathInfo.path,
        headers: this.headerSanitizer.sanitizeRequest(request.headers),
        startedAt,
      };
      await this.pluginManager.runBeforeRequest(context);

      if (!environment.credentialId) {
        throw new CredentialNotFoundError(`environment ${service.slug}/${environment.name}`);
      }
      const { credential, secret } = await this.credentialManager.getDecryptedById(
        environment.credentialId,
      );
      audit.credentialVersion = credential.version;

      // 5. URL upstream: http(s) → ws(s), con el mismo guard SSRF
      const httpUrl = buildUpstreamUrl(service.baseUrl, pathInfo.path + pathInfo.query);
      const wsUrl = WebSocketGateway.toWebSocketUrl(httpUrl);

      // 6. El driver completa los headers del handshake
      const driver = this.driverRegistry.get(service.authDriver);
      const prepared = await driver.prepare({
        service,
        credential: secret,
        request: { method: 'GET', url: wsUrl, headers: context.headers, body: null },
      });

      // 7. Conexión al upstream + 101 hacia el cliente → túnel transparente
      const upstreamWs = new WebSocket(prepared.request.url, {
        headers: prepared.request.headers,
      });
      await WebSocketGateway.waitForOpen(upstreamWs);

      this.wss.handleUpgrade(request, socket, head, (clientWs) => {
        WebSocketGateway.bridge(clientWs, upstreamWs);
      });

      audit.statusCode = 101;
    } catch (error) {
      audit.error = error instanceof Error ? error.message : String(error);
      audit.statusCode =
        error && typeof error === 'object' && 'statusCode' in error
          ? (error.statusCode as number)
          : 500;
      WebSocketGateway.rejectUpgrade(socket, audit.statusCode, audit.error);
    } finally {
      audit.latencyMs = Date.now() - startedAt;
      await this.auditService.record(audit);
    }
  }

  /** Túnel bidireccional transparente: no se interpretan frames. */
  private static bridge(clientWs: WebSocket, upstreamWs: WebSocket): void {
    clientWs.on('message', (data: Buffer, isBinary: boolean) => {
      if (upstreamWs.readyState === WebSocket.OPEN) {
        upstreamWs.send(data, { binary: isBinary });
      }
    });
    upstreamWs.on('message', (data: Buffer, isBinary: boolean) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(data, { binary: isBinary });
      }
    });

    clientWs.on('close', (code: number, reason: Buffer) =>
      WebSocketGateway.safeClose(upstreamWs, code, reason),
    );
    upstreamWs.on('close', (code: number, reason: Buffer) =>
      WebSocketGateway.safeClose(clientWs, code, reason),
    );
    clientWs.on('error', () => upstreamWs.terminate());
    upstreamWs.on('error', () => clientWs.terminate());
  }

  /**
   * Propaga el cierre con un código válido (1000-4999); si no es válido
   * (p.ej. cierre anómalo 1006), corta con terminate.
   */
  private static safeClose(ws: WebSocket, code: number, reason: Buffer): void {
    if (ws.readyState !== WebSocket.OPEN && ws.readyState !== WebSocket.CONNECTING) {
      ws.terminate();
      return;
    }
    const validCode = code >= 1000 && code < 5000 ? code : 1000;
    try {
      ws.close(validCode, validCode === code ? reason : Buffer.alloc(0));
    } catch {
      ws.terminate();
    }
  }

  private static waitForOpen(ws: WebSocket): Promise<void> {
    return new Promise((resolve, reject) => {
      ws.once('open', resolve);
      ws.once('unexpected-response', (_req, res) =>
        reject(new UpstreamError(`handshake status ${res.statusCode}`)),
      );
      ws.once('error', (error) => reject(new UpstreamError(error.message)));
    });
    // Nota: si falla, el error handler de handleUpgrade cierra el socket del cliente.
  }

  /** WebSocket URL: https://api.openai.com → wss://api.openai.com (o http → ws). */
  private static toWebSocketUrl(httpUrl: URL): URL {
    const wsUrl = new URL(httpUrl.toString());
    if (wsUrl.protocol === 'https:') {
      wsUrl.protocol = 'wss:';
    } else if (wsUrl.protocol === 'http:') {
      wsUrl.protocol = 'ws:';
    } else if (wsUrl.protocol !== 'ws:' && wsUrl.protocol !== 'wss:') {
      throw new UpstreamError(`unsupported protocol: ${wsUrl.protocol}`);
    }
    return wsUrl;
  }

  private static parseGatewayPath(rawUrl: string | undefined): {
    serviceRef: string;
    path: string;
    query: string;
  } | null {
    if (!rawUrl) return null;

    const url = new URL(rawUrl, 'http://localhost');
    if (!url.pathname.startsWith('/gateway/')) return null;

    const rest = url.pathname.slice('/gateway/'.length);
    const slashIndex = rest.indexOf('/');
    const serviceRef = slashIndex === -1 ? rest : rest.slice(0, slashIndex);
    if (!serviceRef) return null;

    return {
      serviceRef,
      path: slashIndex === -1 ? '/' : rest.slice(slashIndex),
      query: url.search,
    };
  }

  private static extractToken(authorization: string | undefined): string {
    if (!authorization || !authorization.startsWith('Bearer ')) {
      throw new InvalidClientTokenError();
    }
    return authorization.slice('Bearer '.length).trim();
  }

  /** Responde un HTTP error al handshake y cierra el socket. */
  private static rejectUpgrade(socket: Duplex, statusCode: number, message: string): void {
    if (socket.destroyed) return;
    socket.write(
      `HTTP/1.1 ${statusCode} Error\r\nContent-Type: application/json\r\nConnection: close\r\n\r\n${JSON.stringify({ error: { code: 'GATEWAY_ERROR', message } })}`,
    );
    socket.destroy();
  }
}
