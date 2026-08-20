import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContainer } from '../../bootstrap.js';

const slugSchema = z.string().regex(/^[a-z0-9][a-z0-9-]*$/, 'slug must be lowercase kebab-case');

const createServiceSchema = z.object({
  name: z.string().min(1),
  slug: slugSchema,
  baseUrl: z.url(),
  authDriver: z.string().min(1),
  driverConfig: z.record(z.string(), z.unknown()).optional(),
  enabled: z.boolean().optional(),
});

const updateServiceSchema = createServiceSchema.partial();

const createEnvironmentSchema = z.object({
  serviceId: z.string().min(1),
  name: z.string().min(1),
  credentialId: z.string().optional(),
});

const createCredentialSchema = z.object({
  serviceId: z.string().min(1),
  name: z.string().min(1),
  secret: z.record(z.string(), z.unknown()),
});

const attachCredentialSchema = z.object({
  credentialId: z.string().min(1),
});

export function registerServiceRoutes(app: FastifyInstance, container: AppContainer): void {
  const { serviceManager, environmentManager, credentialManager } = container;

  app.post('/services', async (request) =>
    serviceManager.create(createServiceSchema.parse(request.body)),
  );

  app.get('/services', async () => serviceManager.list());

  app.get('/services/:id', async (request) =>
    serviceManager.getById((request.params as { id: string }).id),
  );

  app.patch('/services/:id', async (request) =>
    serviceManager.update(
      (request.params as { id: string }).id,
      updateServiceSchema.parse(request.body),
    ),
  );

  app.post('/environments', async (request) =>
    environmentManager.create(createEnvironmentSchema.parse(request.body)),
  );

  app.get('/services/:id/environments', async (request) =>
    environmentManager.listByService((request.params as { id: string }).id),
  );

  app.post('/credentials', async (request) =>
    credentialManager.create(createCredentialSchema.parse(request.body)),
  );

  app.get('/services/:id/credentials', async (request) =>
    credentialManager.listByService((request.params as { id: string }).id),
  );

  /** Asigna una credential a un environment (flujo completo vía API). */
  app.post('/environments/:id/credential', async (request) => {
    const { credentialId } = attachCredentialSchema.parse(request.body);
    return environmentManager.attachCredential(
      (request.params as { id: string }).id,
      credentialId,
    );
  });
}
