import { z } from 'zod';
import { parseDriverData, type AuthDriver, type AuthDriverContext, type AuthDriverResult } from './AuthDriver.js';

const credentialSchema = z.object({
  username: z.string().min(1),
  password: z.string(),
});

/**
 * Authorization: Basic base64(username:password)
 */
export class BasicAuthDriver implements AuthDriver {
  readonly name = 'basic';

  async prepare(context: AuthDriverContext): Promise<AuthDriverResult> {
    const credential = parseDriverData(credentialSchema, context.credential, this.name);
    const encoded = Buffer.from(`${credential.username}:${credential.password}`).toString('base64');

    return {
      request: {
        ...context.request,
        headers: {
          ...context.request.headers,
          Authorization: `Basic ${encoded}`,
        },
      },
    };
  }
}
