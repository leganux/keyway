import { randomUUID } from 'node:crypto';
import { CredentialNotFoundError } from '../core/errors/index.js';
import type { CredentialRepository } from '../database/repositories/CredentialRepository.js';
import type { Credential } from '../database/schema/index.js';
import type { ServiceManager } from '../services/ServiceManager.js';
import type { EncryptionProvider } from './encryption/EncryptionProvider.js';

/**
 * Material secreto de una credencial. Es un objeto JSON cuya forma
 * depende del driver que lo consumirá:
 * - bearer:   { token: "sk-..." }
 * - apiKey:   { apiKey: "..." }
 * - basic:    { username: "...", password: "..." }
 * - cookie:   { cookie: "session=..." }
 * - oauth2:   { clientId, clientSecret, refreshToken, tokenEndpoint }
 * - awsSigV4: { accessKeyId, secretAccessKey, region, service }
 */
export type CredentialSecret = Record<string, unknown>;

export interface CreateCredentialInput {
  serviceId: string;
  name: string;
  secret: CredentialSecret;
}

/** Vista pública de una credencial: nunca incluye material cifrado ni secreto. */
export interface CredentialSummary {
  id: string;
  serviceId: string;
  name: string;
  version: number;
  createdAt: Date;
}

export interface DecryptedCredential {
  credential: Credential;
  secret: CredentialSecret;
}

/**
 * Gestiona credenciales cifradas.
 *
 * - El secreto se cifra (AES-256-GCM vía EncryptionProvider) antes de tocar la DB.
 * - El plaintext nunca se devuelve por las rutas de listado.
 * - Re-crear una credencial con el mismo (serviceId, name) incrementa la versión.
 */
export class CredentialManager {
  constructor(
    private readonly credentialRepository: CredentialRepository,
    private readonly encryption: EncryptionProvider,
    private readonly serviceManager: ServiceManager,
  ) {}

  async create(input: CreateCredentialInput): Promise<CredentialSummary> {
    const service = await this.serviceManager.getById(input.serviceId);

    const versions = await this.credentialRepository.findVersions(service.id, input.name);
    const nextVersion = versions.length > 0 ? versions[0].version + 1 : 1;

    const encrypted = await this.encryption.encrypt(JSON.stringify(input.secret));

    const credential = await this.credentialRepository.create({
      id: randomUUID(),
      serviceId: service.id,
      name: input.name,
      version: nextVersion,
      ciphertext: encrypted.ciphertext,
      iv: encrypted.iv,
      authTag: encrypted.authTag,
    });

    return CredentialManager.toSummary(credential);
  }

  async getById(id: string): Promise<CredentialSummary> {
    return CredentialManager.toSummary(await this.getRawById(id));
  }

  /** Uso interno del data plane: devuelve la credencial con su secreto descifrado. */
  async getDecryptedById(id: string): Promise<DecryptedCredential> {
    const credential = await this.getRawById(id);
    const plaintext = await this.encryption.decrypt({
      ciphertext: credential.ciphertext,
      iv: credential.iv,
      authTag: credential.authTag,
    });
    return { credential, secret: JSON.parse(plaintext) as CredentialSecret };
  }

  /** Última versión de una credencial nombrada de un servicio. */
  async getDecryptedByName(serviceId: string, name: string): Promise<DecryptedCredential> {
    const versions = await this.credentialRepository.findVersions(serviceId, name);
    const latest = versions[0];
    if (!latest) {
      throw new CredentialNotFoundError(`${serviceId}/${name}`);
    }
    return this.getDecryptedById(latest.id);
  }

  async listByService(serviceId: string): Promise<CredentialSummary[]> {
    await this.serviceManager.getById(serviceId);
    const rows = await this.credentialRepository.findByService(serviceId);
    return rows.map(CredentialManager.toSummary);
  }

  private async getRawById(id: string): Promise<Credential> {
    const credential = await this.credentialRepository.findById(id);
    if (!credential) {
      throw new CredentialNotFoundError(id);
    }
    return credential;
  }

  private static toSummary(credential: Credential): CredentialSummary {
    return {
      id: credential.id,
      serviceId: credential.serviceId,
      name: credential.name,
      version: credential.version,
      createdAt: credential.createdAt,
    };
  }
}
