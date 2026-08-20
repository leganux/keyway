import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContainer } from '../../bootstrap.js';

const enabledSchema = z.object({ enabled: z.boolean() });

const auditQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(500).default(100),
});

export function registerOpsRoutes(app: FastifyInstance, container: AppContainer): void {
  const { driverRegistry, driverSettingsRepository, pluginManager, pluginSettingsRepository, auditRepository } =
    container;

  app.get('/drivers', async () => driverRegistry.list());

  app.patch('/drivers/:name', async (request) => {
    const { enabled } = enabledSchema.parse(request.body);
    const name = (request.params as { name: string }).name;
    if (enabled) {
      driverRegistry.enable(name);
    } else {
      driverRegistry.disable(name);
    }
    await driverSettingsRepository.setEnabled(name, enabled);
    return { name, enabled };
  });

  app.get('/plugins', async () => pluginManager.list());

  app.patch('/plugins/:name', async (request) => {
    const { enabled } = enabledSchema.parse(request.body);
    const name = (request.params as { name: string }).name;
    if (enabled) {
      pluginManager.enable(name);
    } else {
      pluginManager.disable(name);
    }
    await pluginSettingsRepository.setEnabled(name, enabled);
    return { name, enabled };
  });

  app.get('/audit', async (request) => {
    const { limit } = auditQuerySchema.parse(request.query ?? {});
    return auditRepository.findRecent(limit);
  });
}
