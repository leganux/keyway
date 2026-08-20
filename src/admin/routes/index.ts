import type { FastifyBaseLogger, FastifyInstance, RawReplyDefaultExpression, RawRequestDefaultExpression, RawServerDefault } from 'fastify';
import type { AppContainer } from '../../bootstrap.js';
import { makeAdminAuth } from '../adminAuth.js';
import { registerAliasRoutes } from './aliases.js';
import { registerClientRoutes } from './clients.js';
import { registerOpsRoutes } from './ops.js';
import { registerPolicyRoutes } from './policies.js';
import { registerServiceRoutes } from './services.js';

/**
 * API administrativa (control plane).
 * Toda la lógica vive en los managers; las rutas solo validan entrada con Zod.
 */
export function registerAdminRoutes<L extends FastifyBaseLogger>(
  app: FastifyInstance<RawServerDefault, RawRequestDefaultExpression, RawReplyDefaultExpression, L>,
  container: AppContainer,
): void {
  void app.register(
    async (scope) => {
      scope.addHook('preHandler', makeAdminAuth(container.config, container.tokenManager));

      registerServiceRoutes(scope, container);
      registerAliasRoutes(scope, container);
      registerClientRoutes(scope, container);
      registerPolicyRoutes(scope, container);
      registerOpsRoutes(scope, container);
    },
    { prefix: '/admin' },
  );
}
