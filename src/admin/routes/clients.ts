import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContainer } from '../../bootstrap.js';

const createClientSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
  isAdmin: z.boolean().optional(),
});

const updateClientSchema = z.object({
  enabled: z.boolean(),
});

const createTokenSchema = z.object({
  environment: z.string().min(1).optional(),
  name: z.string().optional(),
  expiresAt: z.coerce.date().optional(),
});

export function registerClientRoutes(app: FastifyInstance, container: AppContainer): void {
  const { clientManager, tokenManager } = container;

  app.post('/clients', async (request) =>
    clientManager.create(createClientSchema.parse(request.body)),
  );

  app.get('/clients', async () => clientManager.list());

  app.patch('/clients/:id', async (request) => {
    const input = updateClientSchema.parse(request.body);
    return clientManager.setEnabled((request.params as { id: string }).id, input.enabled);
  });

  /** El token completo se devuelve UNA sola vez, aquí. */
  app.post('/clients/:id/tokens', async (request) =>
    tokenManager.create(
      (request.params as { id: string }).id,
      createTokenSchema.parse(request.body ?? {}),
    ),
  );

  app.get('/clients/:id/tokens', async (request) =>
    tokenManager.listByClient((request.params as { id: string }).id),
  );

  app.post('/tokens/:tokenId/revoke', async (request) => {
    await tokenManager.revoke((request.params as { tokenId: string }).tokenId);
    return { revoked: true };
  });
}
