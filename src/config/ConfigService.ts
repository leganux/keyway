import { randomBytes } from 'node:crypto';
import { z } from 'zod';

const MASTER_KEY_REGEX = /^[0-9a-f]{64}$/i;

const envSchema = z.object({
  LLAVERO_MASTER_KEY: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z
      .string()
      .regex(MASTER_KEY_REGEX, 'LLAVERO_MASTER_KEY must be 64 hex chars (32 bytes)')
      .optional(),
  ),
  LLAVERO_ADMIN_KEY: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.string().min(16, 'LLAVERO_ADMIN_KEY must be at least 16 chars').optional(),
  ),
  LLAVERO_PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  LLAVERO_HOST: z.string().min(1).default('0.0.0.0'),
  DATABASE_URL: z.string().min(1).default('./data/llavero.sqlite'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
});

export type NodeEnvironment = 'development' | 'test' | 'production';

/**
 * Configuración centralizada de Llavero.
 * Lee y valida las variables de entorno una sola vez al arrancar.
 */
export class ConfigService {
  /** Clave maestra en formato hex (32 bytes). Nunca se persiste. */
  readonly masterKey: string;
  /** true si la master key fue generada efímeramente (solo fuera de producción). */
  readonly masterKeyEphemeral: boolean;
  /** Clave de la API administrativa. Vacía → abierta en dev/test, deshabilitada en prod. */
  readonly adminKey: string | null;
  readonly port: number;
  readonly host: string;
  readonly databaseUrl: string;
  readonly logLevel: string;
  readonly nodeEnv: NodeEnvironment;

  constructor(env: NodeJS.ProcessEnv = process.env) {
    const parsed = envSchema.parse(env);

    this.port = parsed.LLAVERO_PORT;
    this.host = parsed.LLAVERO_HOST;
    this.databaseUrl = parsed.DATABASE_URL;
    this.logLevel = parsed.LOG_LEVEL;
    this.nodeEnv = parsed.NODE_ENV;
    this.adminKey = parsed.LLAVERO_ADMIN_KEY ?? null;

    if (parsed.LLAVERO_MASTER_KEY) {
      this.masterKey = parsed.LLAVERO_MASTER_KEY.toLowerCase();
      this.masterKeyEphemeral = false;
    } else if (parsed.NODE_ENV === 'production') {
      throw new Error(
        'LLAVERO_MASTER_KEY is required in production. Generate one with: openssl rand -hex 32',
      );
    } else {
      // Clave efímera para desarrollo/tests: las credenciales cifradas no
      // sobrevivirán un reinicio del proceso.
      this.masterKey = randomBytes(32).toString('hex');
      this.masterKeyEphemeral = true;
    }
  }

  hasValidMasterKey(): boolean {
    return MASTER_KEY_REGEX.test(this.masterKey);
  }

  isProduction(): boolean {
    return this.nodeEnv === 'production';
  }
}
