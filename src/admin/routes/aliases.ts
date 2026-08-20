import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContainer } from '../../bootstrap.js';

const upsertAliasSchema = z.object({
  serviceId: z.string().min(1),
  environmentId: z.string().min(1),
});

const createAliasSchema = upsertAliasSchema.extend({
  name: z.string().min(1),
});

export function registerAliasRoutes(app: FastifyInstance, container: AppContainer): void {
  const { aliasManager } = container;

  app.post('/aliases', async (request) => {
    const input = createAliasSchema.parse(request.body);
    return aliasManager.create(input.name, input.serviceId, input.environmentId);
  });

  app.get('/aliases', async () => aliasManager.list());

  app.patch('/aliases/:name', async (request) => {
    const input = upsertAliasSchema.parse(request.body);
    return aliasManager.updateTarget(
      (request.params as { name: string }).name,
      input.serviceId,
      input.environmentId,
    );
  });
}
