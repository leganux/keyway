import { randomUUID } from 'node:crypto';
import { ConflictError, ServiceNotFoundError } from '../core/errors/index.js';
import type { Service } from '../database/schema/index.js';
import type { ServiceRepository } from '../database/repositories/ServiceRepository.js';

export interface CreateServiceInput {
  name: string;
  slug: string;
  baseUrl: string;
  authDriver: string;
  driverConfig?: Record<string, unknown>;
  enabled?: boolean;
}

export type UpdateServiceInput = Partial<CreateServiceInput>;

/**
 * Lógica de negocio de Services (upstreams).
 * La validación de entrada ocurre en el boundary HTTP (Zod), no aquí.
 */
export class ServiceManager {
  constructor(private readonly serviceRepository: ServiceRepository) {}

  async create(input: CreateServiceInput): Promise<Service> {
    const existing = await this.serviceRepository.findBySlug(input.slug);
    if (existing) {
      throw new ConflictError(`Service slug already exists: ${input.slug}`);
    }

    return this.serviceRepository.create({
      id: randomUUID(),
      name: input.name,
      slug: input.slug,
      baseUrl: input.baseUrl,
      authDriver: input.authDriver,
      driverConfig: input.driverConfig ?? null,
      enabled: input.enabled ?? true,
    });
  }

  async getById(id: string): Promise<Service> {
    const service = await this.serviceRepository.findById(id);
    if (!service) {
      throw new ServiceNotFoundError(id);
    }
    return service;
  }

  async getBySlug(slug: string): Promise<Service> {
    const service = await this.serviceRepository.findBySlug(slug);
    if (!service) {
      throw new ServiceNotFoundError(slug);
    }
    return service;
  }

  async list(): Promise<Service[]> {
    return this.serviceRepository.findAll();
  }

  async update(id: string, input: UpdateServiceInput): Promise<Service> {
    await this.getById(id);

    if (input.slug) {
      const existing = await this.serviceRepository.findBySlug(input.slug);
      if (existing && existing.id !== id) {
        throw new ConflictError(`Service slug already exists: ${input.slug}`);
      }
    }

    const updated = await this.serviceRepository.update(id, input);
    return updated as Service;
  }
}
