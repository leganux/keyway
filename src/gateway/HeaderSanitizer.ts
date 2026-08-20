import type { IncomingHttpHeaders } from 'node:http';

/**
 * Headers que nunca viajan al upstream:
 * - hop-by-hop (RFC 7230): connection, keep-alive, transfer-encoding, upgrade, te, trailer
 * - host: lo fija el cliente HTTP a partir de la URL destino
 * - authorization / proxy-authorization / cookie: credenciales del CLIENTE de Llavero;
 *   el driver inyectará únicamente la autenticación del proveedor
 * - x-llavero-env: header interno de control
 */
const DROP_REQUEST_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'host',
  'authorization',
  'cookie',
  'x-llavero-env',
]);

/** Headers hop-by-hop que no se devuelven al cliente desde el upstream. */
const DROP_RESPONSE_HEADERS = new Set([
  'connection',
  'keep-alive',
  'transfer-encoding',
  'upgrade',
  'te',
  'trailer',
]);

/**
 * Limpia los headers antes de construir el request al upstream
 * (y la respuesta de vuelta al cliente).
 *
 * Nota: content-length se CONSERVA en el request porque el gateway hace
 * passthrough del body sin modificarlo; la longitud sigue siendo válida.
 */
export class HeaderSanitizer {
  sanitizeRequest(headers: IncomingHttpHeaders): Record<string, string> {
    const sanitized: Record<string, string> = {};

    for (const [name, value] of Object.entries(headers)) {
      const lowerName = name.toLowerCase();
      if (DROP_REQUEST_HEADERS.has(lowerName) || value === undefined) {
        continue;
      }
      sanitized[lowerName] = Array.isArray(value) ? value.join(', ') : value;
    }

    return sanitized;
  }

  sanitizeResponse(headers: Record<string, string | string[] | undefined>): Record<string, string | string[]> {
    const sanitized: Record<string, string | string[]> = {};

    for (const [name, value] of Object.entries(headers)) {
      const lowerName = name.toLowerCase();
      if (DROP_RESPONSE_HEADERS.has(lowerName) || value === undefined) {
        continue;
      }
      sanitized[lowerName] = value;
    }

    return sanitized;
  }
}
