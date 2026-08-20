import { RateLimitError } from '../core/errors/index.js';
import type { GatewayContext } from '../gateway/GatewayContext.js';
import type { LlaveroPlugin, PluginContext } from './Plugin.js';

interface WindowCounter {
  count: number;
  resetAt: number;
}

const DEFAULT_LIMIT = 60;

/**
 * Plugin de ejemplo: rate limiting en memoria por client.
 *
 * Config (plugin_settings.config): { "requestsPerMinute": 60 }
 */
export class RateLimitPlugin implements LlaveroPlugin {
  readonly name = 'rate-limit';
  enabled = true;

  private limit = DEFAULT_LIMIT;
  private readonly hits = new Map<string, WindowCounter>();

  async onRegister(context: PluginContext): Promise<void> {
    const configured = context.config['requestsPerMinute'];
    if (typeof configured === 'number' && configured > 0) {
      this.limit = configured;
    }
    context.logger.info({ plugin: this.name, limit: this.limit }, 'plugin registered');
  }

  async beforeRequest(context: GatewayContext): Promise<void> {
    const now = Date.now();
    let counter = this.hits.get(context.client.id);

    if (!counter || now >= counter.resetAt) {
      counter = { count: 0, resetAt: now + 60_000 };
      this.hits.set(context.client.id, counter);
    }

    counter.count += 1;
    if (counter.count > this.limit) {
      throw new RateLimitError(context.client.name);
    }
  }
}
