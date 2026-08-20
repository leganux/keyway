import { createHash, timingSafeEqual } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { TokenManager } from '../clients/TokenManager.js';
import type { ConfigService } from '../config/ConfigService.js';

export const ADMIN_COOKIE = 'llavero_admin';

function safeEqual(a: string, b: string): boolean {
  const hashA = createHash('sha256').update(a).digest();
  const hashB = createHash('sha256').update(b).digest();
  return timingSafeEqual(hashA, hashB);
}

function readCookie(request: FastifyRequest, name: string): string | null {
  const header = request.headers.cookie;
  if (!header) return null;
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

/**
 * Auth del control plane (Admin API + Dashboard).
 *
 * Credenciales válidas:
 * - LLAVERO_ADMIN_KEY (si está configurada).
 * - Token llv_* de un CLIENT MARCADO COMO ADMIN.
 *
 * Transporte: header x-llavero-admin-key (API/CLI) o cookie (dashboard).
 * Sin admin key en dev/test → abierto; en producción → 503.
 *
 * Nota de seguridad: un token llv_* de client NO admin NO da acceso.
 */
export function makeAdminAuth(config: ConfigService, tokenManager: TokenManager) {
  return async function adminAuth(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    // Login del dashboard va sin auth (es la puerta).
    if (request.url.startsWith('/dashboard/login')) {
      return;
    }

    if (!config.adminKey) {
      if (config.isProduction()) {
        await reply.code(503).send({
          error: {
            code: 'ADMIN_DISABLED',
            message: 'Admin API is disabled: set LLAVERO_ADMIN_KEY to enable it',
          },
        });
      }
      return;
    }

    const provided =
      request.headers['x-llavero-admin-key'] ?? readCookie(request, ADMIN_COOKIE);

    const valid = typeof provided === 'string' && (await validateAdminCredential(provided, config, tokenManager));
    if (!valid) {
      // Dashboard (navegador) → redirigir al login; Admin API (programático) → 401 JSON.
      if (request.url.startsWith('/dashboard')) {
        await reply.code(303).redirect('/dashboard/login');
        return;
      }
      await reply.code(401).send({
        error: { code: 'UNAUTHORIZED', message: 'Invalid admin credential' },
      });
    }
  };
}

/** ¿Credencial válida para el control plane? (admin key o token llv_* de client admin) */
export async function validateAdminCredential(
  credential: string,
  config: ConfigService,
  tokenManager: TokenManager,
): Promise<boolean> {
  if (config.adminKey && safeEqual(credential, config.adminKey)) {
    return true;
  }
  if (credential.startsWith('llv_')) {
    try {
      const { client } = await tokenManager.validate(credential);
      return client.isAdmin;
    } catch {
      return false;
    }
  }
  return false;
}
