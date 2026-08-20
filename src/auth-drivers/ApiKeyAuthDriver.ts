import { z } from 'zod';
import { parseDriverData, type AuthDriver, type AuthDriverContext, type AuthDriverResult } from './AuthDriver.js';

const credentialSchema = z.object({
  apiKey: z.string().min(1),
});

const configSchema = z.object({
  location: z.enum(['header', 'query']).default('header'),
  name: z.string().min(1).default('X-API-Key'),
});

/**
 * API Key en header (X-API-Key por defecto) o en query parameter.
 * Config: { "location": "header" | "query", "name": "X-API-Key" }
 */
export class ApiKeyAuthDriver implements AuthDriver {
  readonly name = 'api-key';

  async prepare(context: AuthDriverContext): Promise<AuthDriverResult> {
    const credential = parseDriverData(credentialSchema, context.credential, this.name);
    const config = parseDriverData(configSchema, context.service.driverConfig, this.name);

    if (config.location === 'query') {
      const url = new URL(context.request.url.toString());
      url.searchParams.set(config.name, credential.apiKey);
      return { request: { ...context.request, url } };
    }

    return {
      request: {
        ...context.request,
        headers: {
          ...context.request.headers,
          [config.name]: credential.apiKey,
        },
      },
    };
  }
}
