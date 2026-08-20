import { randomUUID } from 'node:crypto';
import { AliasNotFoundError, ConflictError } from '../core/errors/index.js';
import type { AliasRepository } from '../database/repositories/AliasRepository.js';
import type { Alias, Environment, Service } from '../database/schema/index.js';
import type { EnvironmentManager } from './EnvironmentManager.js';
import type { ServiceManager } from './ServiceManager.js';

export interface AliasResolution {
  alias: Alias;
  service: Service;
  environment: Environment;
}

/**
 * Aliases: nombres estables que apuntan a (service, environment).
 * Reapuntar un alias no requiere cambios en las aplicaciones cliente.
 */
export class AliasManager {
  constructor(
    private readonly aliasRepository: AliasRepository,
    private readonly serviceManager: ServiceManager,
    private readonly environmentManager: EnvironmentManager,
  ) {}

  async create(name: string, serviceId: string, environmentId: string): Promise<Alias> {
    const existing = await this.aliasRepository.findByName(name);
    if (existing) {
      throw new ConflictError(`Alias already exists: ${name}`);
    }

    const environment = await this.environmentManager.getById(environmentId);
    if (environment.serviceId !== serviceId) {
      throw new ConflictError(`Environment ${environmentId} does not belong to service ${serviceId}`);
    }

    return this.aliasRepository.create({
      id: randomUUID(),
      name,
      serviceId,
      environmentId,
    });
  }

  async getByName(name: string): Promise<Alias> {
    const alias = await this.aliasRepository.findByName(name);
    if (!alias) {
      throw new AliasNotFoundError(name);
    }
    return alias;
  }

  /** Resolución completa: alias → service + environment. Lo usa el gateway. */
  async resolve(name: string): Promise<AliasResolution> {
    const alias = await this.getByName(name);
    const service = await this.serviceManager.getById(alias.serviceId);
    const environment = await this.environmentManager.getById(alias.environmentId);
    return { alias, service, environment };
  }

  async list(): Promise<Alias[]> {
    return this.aliasRepository.findAll();
  }

  async updateTarget(name: string, serviceId: string, environmentId: string): Promise<Alias> {
    const alias = await this.getByName(name);
    const environment = await this.environmentManager.getById(environmentId);
    if (environment.serviceId !== serviceId) {
      throw new ConflictError(`Environment ${environmentId} does not belong to service ${serviceId}`);
    }

    const updated = await this.aliasRepository.updateTarget(alias.id, serviceId, environmentId);
    return updated as Alias;
  }
}
