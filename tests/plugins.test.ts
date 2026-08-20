import { describe, expect, it } from 'vitest';
import { pino } from 'pino';
import { PluginManager } from '../src/plugins/PluginManager.js';
import { RateLimitPlugin } from '../src/plugins/RateLimitPlugin.js';
import { RateLimitError } from '../src/core/errors/index.js';
import type { LlaveroPlugin } from '../src/plugins/Plugin.js';
import type { GatewayContext } from '../src/gateway/GatewayContext.js';

const logger = pino({ level: 'silent' });

function makeContext(): GatewayContext {
  return {
    requestId: 'req-1',
    client: {
      id: 'client-1',
      name: 'app',
      description: null,
      enabled: true,
      createdAt: new Date(),
    },
    service: {
      id: 'svc-1',
      name: 'S',
      slug: 's',
      baseUrl: 'https://api.example.com',
      authDriver: 'bearer',
      driverConfig: null,
      enabled: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    environment: {
      id: 'env-1',
      serviceId: 'svc-1',
      name: 'staging',
      credentialId: 'cred-1',
      createdAt: new Date(),
    },
    method: 'GET',
    path: '/x',
    headers: {},
    startedAt: Date.now(),
  };
}

describe('PluginManager', () => {
  it('registra, lista y deshabilita plugins (un deshabilitado no se ejecuta)', async () => {
    const manager = new PluginManager(logger);
    let calls = 0;
    const plugin: LlaveroPlugin = {
      name: 'contador',
      enabled: true,
      beforeRequest: async () => {
        calls++;
      },
    };

    await manager.register(plugin);
    await manager.runBeforeRequest(makeContext());
    expect(calls).toBe(1);
    expect(manager.list()).toEqual([{ name: 'contador', enabled: true }]);

    manager.disable('contador');
    await manager.runBeforeRequest(makeContext());
    expect(calls).toBe(1); // no se ejecutó
  });
});

describe('RateLimitPlugin', () => {
  it('lanza 429 al superar el límite', async () => {
    const plugin = new RateLimitPlugin();
    await plugin.onRegister({ logger, config: { requestsPerMinute: 2 } });

    const context = makeContext();
    await plugin.beforeRequest(context);
    await plugin.beforeRequest(context);
    await expect(plugin.beforeRequest(context)).rejects.toBeInstanceOf(RateLimitError);
  });
});
