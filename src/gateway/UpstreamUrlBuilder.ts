import { BadRequestError } from '../core/errors/index.js';

/**
 * Construye la URL destino a partir del baseUrl REGISTRADO del service
 * y el path solicitado.
 *
 * Protección SSRF: un path como "//evil.com/x" produciría una URL con
 * otro origin (URL protocol-relative). Se rechaza: la credencial jamás
 * viaja a un hostname distinto al configurado.
 */
export function buildUpstreamUrl(baseUrl: string, pathWithQuery: string): URL {
  const base = new URL(baseUrl);
  const url = new URL(pathWithQuery, base);

  if (url.origin !== base.origin) {
    throw new BadRequestError('Invalid upstream path: origin mismatch');
  }

  return url;
}
