import type { Client, Environment, Service } from '../database/schema/index.js';

/**
 * Contexto normalizado de una petición del gateway.
 * Lo consumen drivers y plugins.
 */
export interface GatewayContext {
  requestId: string;
  client: Client;
  service: Service;
  environment: Environment;
  method: string;
  path: string;
  headers: Record<string, string>;
  startedAt: number;
  /** Disponible en afterRequest/onError. */
  statusCode?: number;
}
