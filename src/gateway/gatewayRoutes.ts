import type {
  FastifyBaseLogger,
  FastifyInstance,
  RawReplyDefaultExpression,
  RawRequestDefaultExpression,
  RawServerDefault,
} from 'fastify';
import type { HttpGateway } from './HttpGateway.js';

const GATEWAY_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];

/**
 * Rutas del data plane.
 *
 * Importante: el content-type parser '*' entrega el body como STREAM crudo
 * (sin parsear). Así uploads, SSE, NDJSON y archivos grandes fluyen sin
 * bufferizarse. Vive en un contexto encapsulado para no afectar otras rutas.
 */
export function registerGatewayRoutes<L extends FastifyBaseLogger>(
  app: FastifyInstance<
    RawServerDefault,
    RawRequestDefaultExpression,
    RawReplyDefaultExpression,
    L
  >,
  gateway: HttpGateway,
): void {
  void app.register(async (scope) => {
    // El body viaja como STREAM crudo (sin parsear): uploads, SSE y NDJSON
    // fluyen sin bufferizarse. Hay que sobreescribir explícitamente los
    // parsers con default global (application/json, text/plain), porque un
    // match exacto gana al wildcard '*' dentro del scope.
    for (const contentType of ['*', 'application/json', 'text/plain']) {
      scope.addContentTypeParser(contentType, (_request, payload, done) => {
        done(null, payload);
      });
    }

    const handler = gateway.handle.bind(gateway);

    scope.route({
      method: GATEWAY_METHODS,
      url: '/gateway/:serviceRef/*',
      handler,
    });

    // /gateway/:serviceRef sin path → path '/'
    scope.route({
      method: GATEWAY_METHODS,
      url: '/gateway/:serviceRef',
      handler,
    });
  });
}
