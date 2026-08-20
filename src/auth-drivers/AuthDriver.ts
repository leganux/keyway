import { ZodError, type ZodType } from 'zod';
import { InvalidCredentialError } from '../core/errors/index.js';
import type { CredentialSecret } from '../credentials/CredentialManager.js';
import type { Service } from '../database/schema/index.js';
import type { PreparedUpstreamRequest } from '../gateway/UpstreamClient.js';

/**
 * Request hacia el upstream que el driver puede completar con autenticación.
 * Mismo tipo que usa el UpstreamClient: el body puede ser stream.
 */
export type UpstreamRequestData = PreparedUpstreamRequest;

export interface AuthDriverContext {
  service: Service;
  /** Material secreto ya descifrado. Su forma depende del driver. */
  credential: CredentialSecret;
  request: UpstreamRequestData;
}

export interface AuthDriverResult {
  request: UpstreamRequestData;
}

/**
 * Un AuthDriver sabe cómo autenticar una petición hacia un proveedor.
 *
 * El Gateway NO conoce mecanismos concretos: resuelve el driver por nombre
 * desde el AuthDriverRegistry y le delega la preparación del request.
 */
export interface AuthDriver {
  readonly name: string;
  prepare(context: AuthDriverContext): Promise<AuthDriverResult>;
}

/** Parsea config/credential con Zod y traduce fallos a InvalidCredentialError. */
export function parseDriverData<T>(schema: ZodType<T>, data: unknown, driverName: string): T {
  try {
    return schema.parse(data ?? {});
  } catch (error) {
    if (error instanceof ZodError) {
      const detail = error.issues
        .map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`)
        .join('; ');
      throw new InvalidCredentialError(`${driverName} → ${detail}`);
    }
    throw error;
  }
}
