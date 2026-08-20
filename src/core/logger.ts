import { pino, type Logger, type LoggerOptions } from 'pino';

/**
 * Rutas que Pino censura automáticamente en todos los logs.
 * Nunca loguear secretos, tokens ni credenciales.
 */
export const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-api-key"]',
  'req.headers["proxy-authorization"]',
  'res.headers["set-cookie"]',
  '*.authorization',
  '*.cookie',
  '*.secret',
  '*.password',
  '*.client_secret',
  '*.clientSecret',
  '*.access_token',
  '*.accessToken',
  '*.refresh_token',
  '*.refreshToken',
  '*.ciphertext',
  '*.masterKey',
];

export function createLogger(level: string, pretty: boolean): Logger {
  const options: LoggerOptions = {
    level,
    redact: {
      paths: REDACT_PATHS,
      censor: '[redacted]',
    },
  };

  if (pretty) {
    options.transport = {
      target: 'pino-pretty',
      options: { translateTime: 'HH:MM:ss.l', ignore: 'pid,hostname' },
    };
  }

  return pino(options);
}
