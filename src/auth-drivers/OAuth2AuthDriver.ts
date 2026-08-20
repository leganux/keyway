import { createHash } from 'node:crypto';
import { request as undiciRequest } from 'undici';
import { z } from 'zod';
import { UpstreamError } from '../core/errors/index.js';
import { parseDriverData, type AuthDriver, type AuthDriverContext, type AuthDriverResult } from './AuthDriver.js';

const credentialSchema = z.object({
  clientId: z.string().min(1),
  clientSecret: z.string().min(1),
  refreshToken: z.string().min(1),
  tokenEndpoint: z.url(),
});

const configSchema = z.object({
  header: z.string().min(1).default('Authorization'),
  prefix: z.string().default('Bearer '),
});

interface CachedToken {
  accessToken: string;
  expiresAt: number;
}

interface TokenEndpointResponse {
  access_token: string;
  expires_in?: number;
}

const EXPIRY_SKEW_MS = 30_000;

/**
 * OAuth2 con refresh_token flow:
 * refresh token → access token (cacheado en memoria, se renueva al expirar)
 * → Authorization: Bearer <access_token>.
 *
 * Los access tokens NO se persisten; viven solo en memoria (MVP).
 */
export class OAuth2AuthDriver implements AuthDriver {
  readonly name = 'oauth2';

  private readonly cache = new Map<string, CachedToken>();

  async prepare(context: AuthDriverContext): Promise<AuthDriverResult> {
    const credential = parseDriverData(credentialSchema, context.credential, this.name);
    const config = parseDriverData(configSchema, context.service.driverConfig, this.name);

    const token = await this.getAccessToken(credential);

    return {
      request: {
        ...context.request,
        headers: {
          ...context.request.headers,
          [config.header]: `${config.prefix}${token}`,
        },
      },
    };
  }

  private async getAccessToken(credential: z.infer<typeof credentialSchema>): Promise<string> {
    const cacheKey = OAuth2AuthDriver.cacheKey(credential);
    const cached = this.cache.get(cacheKey);

    if (cached && cached.expiresAt - EXPIRY_SKEW_MS > Date.now()) {
      return cached.accessToken;
    }

    const fresh = await this.fetchAccessToken(credential);
    this.cache.set(cacheKey, fresh);
    return fresh.accessToken;
  }

  private async fetchAccessToken(
    credential: z.infer<typeof credentialSchema>,
  ): Promise<CachedToken> {
    let response;
    try {
      response = await undiciRequest(credential.tokenEndpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'refresh_token',
          refresh_token: credential.refreshToken,
          client_id: credential.clientId,
          client_secret: credential.clientSecret,
        }).toString(),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new UpstreamError(`oauth2 token endpoint: ${message}`);
    }

    if (response.statusCode < 200 || response.statusCode >= 300) {
      // Drenar y descartar el body de error (no logueamos su contenido por seguridad)
      response.body.resume();
      throw new UpstreamError(`oauth2 token endpoint returned status ${response.statusCode}`);
    }

    const payload = (await response.body.json()) as TokenEndpointResponse;
    if (!payload.access_token) {
      throw new UpstreamError('oauth2 token endpoint returned no access_token');
    }

    return {
      accessToken: payload.access_token,
      expiresAt: Date.now() + (payload.expires_in ?? 3600) * 1000,
    };
  }

  private static cacheKey(credential: z.infer<typeof credentialSchema>): string {
    return createHash('sha256')
      .update(`${credential.clientId}:${credential.tokenEndpoint}:${credential.refreshToken}`)
      .digest('hex');
  }
}
