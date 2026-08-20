import { request as undiciRequest, type Dispatcher } from 'undici';
import { UpstreamError } from '../core/errors/index.js';
import type { PreparedUpstreamRequest, UpstreamClient, UpstreamResponse } from './UpstreamClient.js';

/**
 * Cliente upstream basado en Undici.
 *
 * Seguridad: undici NO sigue redirects por defecto. Un 3xx se devuelve
 * tal cual al cliente, evitando que la credencial viaje a otro hostname.
 */
export class UndiciUpstreamClient implements UpstreamClient {
  async request(request: PreparedUpstreamRequest): Promise<UpstreamResponse> {
    try {
      const response = await undiciRequest(request.url, {
        method: request.method as Dispatcher.HttpMethod,
        headers: request.headers,
        body: request.body ?? undefined,
      });

      return {
        statusCode: response.statusCode,
        headers: response.headers,
        body: response.body,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new UpstreamError(message);
    }
  }
}
