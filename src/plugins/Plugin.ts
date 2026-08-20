import type { Logger } from 'pino';
import type { GatewayContext } from '../gateway/GatewayContext.js';

export interface PluginContext {
  logger: Logger;
  /** Configuración persistida en plugin_settings.config */
  config: Record<string, unknown>;
}

/**
 * Un plugin extiende el comportamiento de Llavero sin tocar el core
 * (rate limiting, métricas, transformaciones, IP restrictions, etc.).
 *
 * Un AuthDriver, en cambio, resuelve cómo autenticar hacia un proveedor.
 * Son conceptos distintos: no mezclar.
 */
export interface LlaveroPlugin {
  readonly name: string;
  enabled: boolean;
  onRegister?(context: PluginContext): Promise<void>;
  beforeRequest?(context: GatewayContext): Promise<void>;
  afterRequest?(context: GatewayContext): Promise<void>;
  onError?(context: GatewayContext, error: Error): Promise<void>;
}
