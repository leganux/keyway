import { randomUUID } from 'node:crypto';
import { ClientNotFoundError, ConflictError } from '../core/errors/index.js';
import type { ClientRepository } from '../database/repositories/ClientRepository.js';
import type { Client } from '../database/schema/index.js';

export interface CreateClientInput {
  name: string;
  description?: string;
  isAdmin?: boolean;
}

/**
 * Clients: aplicaciones, servidores, desarrolladores, pipelines o
 * integraciones que consumen el gateway.
 */
export class ClientManager {
  constructor(private readonly clientRepository: ClientRepository) {}

  async create(input: CreateClientInput): Promise<Client> {
    const existing = await this.clientRepository.findByName(input.name);
    if (existing) {
      throw new ConflictError(`Client name already exists: ${input.name}`);
    }

    return this.clientRepository.create({
      id: randomUUID(),
      name: input.name,
      description: input.description ?? null,
      isAdmin: input.isAdmin ?? false,
      enabled: true,
    });
  }

  async getById(id: string): Promise<Client> {
    const client = await this.clientRepository.findById(id);
    if (!client) {
      throw new ClientNotFoundError(id);
    }
    return client;
  }

  async getByName(name: string): Promise<Client> {
    const client = await this.clientRepository.findByName(name);
    if (!client) {
      throw new ClientNotFoundError(name);
    }
    return client;
  }

  async list(): Promise<Client[]> {
    return this.clientRepository.findAll();
  }

  async setEnabled(id: string, enabled: boolean): Promise<Client> {
    await this.getById(id);
    const updated = await this.clientRepository.setEnabled(id, enabled);
    return updated as Client;
  }
}
