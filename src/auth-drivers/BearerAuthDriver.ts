import { z } from 'zod';
import { parseDriverData, type AuthDriver, type AuthDriverContext, type AuthDriverResult } from './AuthDriver.js';

const credentialSchema = z.object({
  token: z.string().min(1),
});

const configSchema = z.object({
  header: z.string().min(1).default('Authorization'),
  prefix: z.string().default('Bearer '),
});

/**
 * Authorization: Bearer <token>
 * Configurable: { "header": "Authorization", "prefix": "Bearer " }
 */
export class BearerAuthDriver implements AuthDriver {
  readonly name = 'bearer';

  async prepare(context: AuthDriverContext): Promise<AuthDriverResult> {
    const credential = parseDriverData(credentialSchema, context.credential, this.name);
    const config = parseDriverData(configSchema, context.service.driverConfig, this.name);

    return {
      request: {
        ...context.request,
        headers: {
          ...context.request.headers,
          [config.header]: `${config.prefix}${credential.token}`,
        },
      },
    };
  }
}
