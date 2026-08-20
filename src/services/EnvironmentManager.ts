import { randomUUID } from 'node:crypto';
import { ConflictError, CredentialNotFoundError, EnvironmentNotFoundError } from '../core/errors/index.js';
import type { CredentialRepository } from '../database/repositories/CredentialRepository.js';
import type { EnvironmentRepository } from '../database/repositories/EnvironmentRepository.js';
import type { Environment, Service } from '../database/schema/index.js';
import type { ServiceManager } from './ServiceManager.js';

export interface CreateEnvironmentInput {
  serviceId: string;
  name: string;
  credentialId?: string;
}

/**
 * Lógica de negocio de Environments.
 * Los nombres son libres (no se hardcodea dev/staging/prod).
 */
export class EnvironmentManager {
  constructor(
    private readonly environmentRepository: EnvironmentRepository,
    private readonly credentialRepository: CredentialRepository,
    private readonly serviceManager: ServiceManager,
  ) {}

  async create(input: CreateEnvironmentInput): Promise<Environment> {
    const service = await this.serviceManager.getById(input.serviceId);

    const existing = await this.environmentRepository.findByServiceAndName(
      service.id,
      input.name,
    );
    if (existing) {
      throw new ConflictError(`Environment already exists: ${service.slug}/${input.name}`);
    }

    if (input.credentialId) {
      await this.assertCredentialBelongsToService(service, input.credentialId);
    }

    return this.environmentRepository.create({
      id: randomUUID(),
      serviceId: service.id,
      name: input.name,
      credentialId: input.credentialId ?? null,
    });
  }

  async getById(id: string): Promise<Environment> {
    const environment = await this.environmentRepository.findById(id);
    if (!environment) {
      throw new EnvironmentNotFoundError(id);
    }
    return environment;
  }

  async getByServiceAndName(serviceId: string, name: string): Promise<Environment> {
    const environment = await this.environmentRepository.findByServiceAndName(serviceId, name);
    if (!environment) {
      throw new EnvironmentNotFoundError(`${serviceId}/${name}`);
    }
    return environment;
  }

  async listByService(serviceId: string): Promise<Environment[]> {
    await this.serviceManager.getById(serviceId);
    return this.environmentRepository.findByService(serviceId);
  }

  /** Asocia una credencial existente al environment (misma service). */
  async attachCredential(environmentId: string, credentialId: string): Promise<Environment> {
    const environment = await this.getById(environmentId);
    const service = await this.serviceManager.getById(environment.serviceId);
    await this.assertCredentialBelongsToService(service, credentialId);

    const updated = await this.environmentRepository.setCredential(environmentId, credentialId);
    return updated as Environment;
  }

  private async assertCredentialBelongsToService(
    service: Service,
    credentialId: string,
  ): Promise<void> {
    const credential = await this.credentialRepository.findById(credentialId);
    if (!credential || credential.serviceId !== service.id) {
      throw new CredentialNotFoundError(`${credentialId} (service ${service.slug})`);
    }
  }
}
