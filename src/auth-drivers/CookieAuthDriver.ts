import { z } from 'zod';
import { parseDriverData, type AuthDriver, type AuthDriverContext, type AuthDriverResult } from './AuthDriver.js';

const credentialSchema = z.object({
  /** Valor completo del header Cookie, ej. "session=abc123" o "a=1; b=2". */
  cookie: z.string().min(1),
});

/**
 * Inyección de Cookie hacia el proveedor: Cookie: <credential.cookie>
 * (Captura de Set-Cookie queda para versiones posteriores.)
 */
export class CookieAuthDriver implements AuthDriver {
  readonly name = 'cookie';

  async prepare(context: AuthDriverContext): Promise<AuthDriverResult> {
    const credential = parseDriverData(credentialSchema, context.credential, this.name);

    return {
      request: {
        ...context.request,
        headers: {
          ...context.request.headers,
          Cookie: credential.cookie,
        },
      },
    };
  }
}
