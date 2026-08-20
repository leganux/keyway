import type { Logger } from 'pino';
import { PluginNotFoundError } from '../core/errors/index.js';
import type { GatewayContext } from '../gateway/GatewayContext.js';
import type { LlaveroPlugin, PluginContext } from './Plugin.js';

export interface PluginInfo {
  name: string;
  enabled: boolean;
}

/**
 * Registry + ejecución de hooks de plugins.
 * Un plugin deshabilitado nunca se ejecuta.
 */
export class PluginManager {
  private readonly plugins = new Map<string, LlaveroPlugin>();

  constructor(private readonly logger: Logger) {}

  async register(plugin: LlaveroPlugin, config: Record<string, unknown> = {}): Promise<void> {
    this.plugins.set(plugin.name, plugin);
    if (plugin.onRegister) {
      const context: PluginContext = { logger: this.logger, config };
      await plugin.onRegister(context);
    }
  }

  unregister(name: string): void {
    this.plugins.delete(name);
  }

  has(name: string): boolean {
    return this.plugins.has(name);
  }

  enable(name: string): void {
    this.getPlugin(name).enabled = true;
  }

  disable(name: string): void {
    this.getPlugin(name).enabled = false;
  }

  list(): PluginInfo[] {
    return [...this.plugins.values()].map((plugin) => ({
      name: plugin.name,
      enabled: plugin.enabled,
    }));
  }

  async runBeforeRequest(context: GatewayContext): Promise<void> {
    for (const plugin of this.plugins.values()) {
      if (plugin.enabled && plugin.beforeRequest) {
        await plugin.beforeRequest(context);
      }
    }
  }

  async runAfterRequest(context: GatewayContext): Promise<void> {
    for (const plugin of this.plugins.values()) {
      if (plugin.enabled && plugin.afterRequest) {
        await plugin.afterRequest(context);
      }
    }
  }

  async runOnError(context: GatewayContext, error: Error): Promise<void> {
    for (const plugin of this.plugins.values()) {
      if (!plugin.enabled || !plugin.onError) continue;
      try {
        await plugin.onError(context, error);
      } catch (pluginError) {
        this.logger.warn({ err: pluginError, plugin: plugin.name }, 'plugin onError failed');
      }
    }
  }

  private getPlugin(name: string): LlaveroPlugin {
    const plugin = this.plugins.get(name);
    if (!plugin) {
      throw new PluginNotFoundError(name);
    }
    return plugin;
  }
}
