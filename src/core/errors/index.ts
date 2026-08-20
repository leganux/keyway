/**
 * Errores de dominio de Llavero.
 *
 * Pequeños y con statusCode para que el error handler global
 * pueda mapearlos a HTTP sin lógica extra.
 */
export class AppError extends Error {
  constructor(
    message: string,
    readonly statusCode: number,
    readonly code: string,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class ServiceNotFoundError extends AppError {
  constructor(ref: string) {
    super(`Service not found: ${ref}`, 404, 'SERVICE_NOT_FOUND');
  }
}

export class EnvironmentNotFoundError extends AppError {
  constructor(ref: string) {
    super(`Environment not found: ${ref}`, 404, 'ENVIRONMENT_NOT_FOUND');
  }
}

export class CredentialNotFoundError extends AppError {
  constructor(ref: string) {
    super(`Credential not found: ${ref}`, 404, 'CREDENTIAL_NOT_FOUND');
  }
}

export class AliasNotFoundError extends AppError {
  constructor(ref: string) {
    super(`Alias not found: ${ref}`, 404, 'ALIAS_NOT_FOUND');
  }
}

export class ConflictError extends AppError {
  constructor(message: string) {
    super(message, 409, 'CONFLICT');
  }
}

export class ClientNotFoundError extends AppError {
  constructor(ref: string) {
    super(`Client not found: ${ref}`, 404, 'CLIENT_NOT_FOUND');
  }
}

export class InvalidClientTokenError extends AppError {
  constructor() {
    super('Invalid client token', 401, 'INVALID_CLIENT_TOKEN');
  }
}

export class PolicyDeniedError extends AppError {
  constructor(reason: string) {
    super(`Policy denied: ${reason}`, 403, 'POLICY_DENIED');
  }
}

export class DriverNotFoundError extends AppError {
  constructor(name: string) {
    super(`Auth driver not registered: ${name}`, 500, 'DRIVER_NOT_FOUND');
  }
}

export class DriverUnavailableError extends AppError {
  constructor(name: string) {
    super(`Auth driver unavailable (disabled): ${name}`, 503, 'DRIVER_UNAVAILABLE');
  }
}

export class InvalidCredentialError extends AppError {
  constructor(detail: string) {
    super(`Invalid credential material: ${detail}`, 500, 'INVALID_CREDENTIAL');
  }
}

export class BadRequestError extends AppError {
  constructor(message: string) {
    super(message, 400, 'BAD_REQUEST');
  }
}

export class UpstreamError extends AppError {
  constructor(message: string) {
    super(`Upstream error: ${message}`, 502, 'UPSTREAM_ERROR');
  }
}

export class PluginNotFoundError extends AppError {
  constructor(name: string) {
    super(`Plugin not registered: ${name}`, 404, 'PLUGIN_NOT_FOUND');
  }
}

export class RateLimitError extends AppError {
  constructor(client: string) {
    super(`Rate limit exceeded for client: ${client}`, 429, 'RATE_LIMITED');
  }
}
