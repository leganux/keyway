import fastifyFormbody from '@fastify/formbody';
import Fastify from 'fastify';
import { ZodError } from 'zod';
import { registerDashboardRoutes } from './admin/dashboard/routes.js';
import { registerAdminRoutes } from './admin/routes/index.js';
import type { AppContainer } from './bootstrap.js';
import { AppError } from './core/errors/index.js';
import { registerGatewayRoutes } from './gateway/gatewayRoutes.js';

/**
 * Construye la aplicación Fastify.
 * Separada del listen() para poder usar fastify.inject() en tests.
 */
export function buildApp(container: AppContainer) {
  const app = Fastify({
    loggerInstance: container.logger,
  });

  // Error handler global: AppError → su statusCode/code; ZodError → 400; resto → 500.
  app.setErrorHandler((error: unknown, request, reply) => {
    if (error instanceof AppError) {
      if (error.statusCode >= 500) {
        request.log.error({ err: error }, 'internal domain error');
      }
      void reply.code(error.statusCode).send({
        error: { code: error.code, message: error.message },
      });
      return;
    }

    if (error instanceof ZodError) {
      void reply.code(400).send({
        error: {
          code: 'VALIDATION_ERROR',
          message: error.issues
            .map((issue) => `${issue.path.join('.') || '(body)'}: ${issue.message}`)
            .join('; '),
        },
      });
      return;
    }

    const err = error as { statusCode?: number; code?: string; message?: string };
    const statusCode = err.statusCode ?? 500;
    if (statusCode >= 500) {
      request.log.error({ err: error }, 'unhandled error');
    }
    void reply.code(statusCode).send({
      error: {
        code: statusCode >= 500 ? 'INTERNAL_ERROR' : (err.code ?? 'ERROR'),
        message: statusCode >= 500 ? 'Internal server error' : err.message,
      },
    });
  });

  // Health: el proceso está vivo. No toca recursos externos.
  app.get('/health', async () => ({ status: 'ok' }));

  // Ready: la aplicación puede atender tráfico real.
  app.get('/ready', async (_request, reply) => {
    const checks = {
      database: container.db.healthCheck(),
      masterKey: container.config.hasValidMasterKey(),
      core: true,
    };
    const ready = Object.values(checks).every(Boolean);

    return reply.code(ready ? 200 : 503).send({
      status: ready ? 'ready' : 'not_ready',
      checks,
    });
  });

  void app.register(fastifyFormbody);

  registerGatewayRoutes(app, container.httpGateway);
  registerAdminRoutes(app, container);
  registerDashboardRoutes(app, container);

  // WebSockets: upgrade HTTP → proxy transparente (mismo pipeline que HTTP).
  app.server.on('upgrade', (request, socket, head) => {
    void container.webSocketGateway.handleUpgrade(request, socket, head);
  });

  return app;
}
