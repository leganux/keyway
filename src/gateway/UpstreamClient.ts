import type { Readable } from 'node:stream';

/**
 * Request ya preparado (sanitizado + autenticado por el driver) hacia el upstream.
 */
export interface PreparedUpstreamRequest {
  method: string;
  url: URL;
  headers: Record<string, string>;
  body?: Readable | string | Buffer | null;
}

export interface UpstreamResponse {
  statusCode: number;
  headers: Record<string, string | string[] | undefined>;
  /** Stream: nunca se bufferiza completo. */
  body: Readable;
}

/**
 * Abstracción del cliente HTTP hacia proveedores.
 * Implementación inicial: Undici. Permite cambiar de cliente sin tocar el gateway.
 */
export interface UpstreamClient {
  request(request: PreparedUpstreamRequest): Promise<UpstreamResponse>;
}
