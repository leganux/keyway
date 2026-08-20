import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContainer } from '../../bootstrap.js';

const upsertPolicySchema = z.object({
  clientId: z.string().min(1),
  serviceId: z.string().min(1),
  environments: z.array(z.string().min(1)).min(1),
  methods: z.array(z.string().min(1)).min(1),
  paths: z.array(z.string().min(1)).min(1),
});

export function registerPolicyRoutes(app: FastifyInstance, container: AppContainer): void {
  const { policyEngine } = container;

  app.post('/policies', async (request) =>
    policyEngine.upsertPolicy(upsertPolicySchema.parse(request.body)),
  );

  app.get('/policies', async () => policyEngine.listPolicies());

  app.get('/clients/:id/policies', async (request) =>
    policyEngine.listByClient((request.params as { id: string }).id),
  );
}
