import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { InvalidClientTokenError } from '../core/errors/index.js';
import type { TokenRepository } from '../database/repositories/TokenRepository.js';
import type { ApiToken, Client } from '../database/schema/index.js';
import type { ClientManager } from './ClientManager.js';

export interface CreateTokenInput {
  /** Etiqueta del entorno: dev, stg, prod o personalizada. */
  environment?: string;
  name?: string;
  expiresAt?: Date;
}

/** El token completo SOLO se devuelve una vez, al crearlo. */
export interface CreatedToken {
  id: string;
  token: string;
  prefix: string;
  expiresAt: Date | null;
}

export interface AuthenticatedClient {
  client: Client;
  token: ApiToken;
}

const RANDOM_BYTES = 24; // 192 bits de entropía
const PREFIX_LENGTH = 12; // ej. "llv_dev_a1b2"

/**
 * Tokens internos llv_*.
 *
 * - Formato: llv_<env>_<random base64url>
 * - En DB solo se guarda el hash SHA-256, el prefix y metadatos.
 * - El token plano nunca se persiste ni se loguea.
 */
export class TokenManager {
  constructor(
    private readonly tokenRepository: TokenRepository,
    private readonly clientManager: ClientManager,
  ) {}

  async create(clientId: string, input: CreateTokenInput = {}): Promise<CreatedToken> {
    await this.clientManager.getById(clientId);

    const environment = (input.environment ?? 'dev').toLowerCase();
    const random = randomBytes(RANDOM_BYTES).toString('base64url');
    const token = `llv_${environment}_${random}`;

    const created = await this.tokenRepository.create({
      id: randomUUID(),
      clientId,
      name: input.name ?? null,
      prefix: token.slice(0, PREFIX_LENGTH),
      hash: TokenManager.hash(token),
      expiresAt: input.expiresAt ?? null,
      enabled: true,
    });

    return {
      id: created.id,
      token,
      prefix: created.prefix,
      expiresAt: created.expiresAt,
    };
  }

  /**
   * Valida un token entrante y devuelve el cliente autenticado.
   * Lanza InvalidClientTokenError ante cualquier fallo (mensaje genérico a propósito).
   */
  async validate(rawToken: string): Promise<AuthenticatedClient> {
    const token = await this.tokenRepository.findByHash(TokenManager.hash(rawToken));

    if (!token || !token.enabled) {
      throw new InvalidClientTokenError();
    }
    if (token.expiresAt && token.expiresAt.getTime() <= Date.now()) {
      throw new InvalidClientTokenError();
    }

    let client: Client;
    try {
      client = await this.clientManager.getById(token.clientId);
    } catch {
      throw new InvalidClientTokenError();
    }
    if (!client.enabled) {
      throw new InvalidClientTokenError();
    }

    await this.tokenRepository.touch(token.id);
    return { client, token };
  }

  async revoke(tokenId: string): Promise<void> {
    await this.tokenRepository.setEnabled(tokenId, false);
  }

  async listByClient(clientId: string): Promise<Omit<ApiToken, 'hash'>[]> {
    await this.clientManager.getById(clientId);
    const tokens = await this.tokenRepository.findByClient(clientId);
    // El hash tampoco hace falta exponerlo fuera de la capa de autenticación.
    return tokens.map(({ hash: _hash, ...rest }) => rest);
  }

  private static hash(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }
}
