import { eq } from 'drizzle-orm';
import type { LlaveroDatabase } from '../DatabaseProvider.js';
import { clients, type Client } from '../schema/index.js';

export interface CreateClientData {
  id: string;
  name: string;
  description?: string | null;
  isAdmin?: boolean;
  enabled?: boolean;
}

export interface ClientRepository {
  create(data: CreateClientData): Promise<Client>;
  findById(id: string): Promise<Client | null>;
  findByName(name: string): Promise<Client | null>;
  findAll(): Promise<Client[]>;
  setEnabled(id: string, enabled: boolean): Promise<Client | null>;
}

export class DrizzleClientRepository implements ClientRepository {
  constructor(private readonly db: LlaveroDatabase) {}

  async create(data: CreateClientData): Promise<Client> {
    this.db.insert(clients).values(data).run();
    const created = await this.findById(data.id);
    return created as Client;
  }

  async findById(id: string): Promise<Client | null> {
    const row = this.db.select().from(clients).where(eq(clients.id, id)).get();
    return row ?? null;
  }

  async findByName(name: string): Promise<Client | null> {
    const row = this.db.select().from(clients).where(eq(clients.name, name)).get();
    return row ?? null;
  }

  async findAll(): Promise<Client[]> {
    return this.db.select().from(clients).all();
  }

  async setEnabled(id: string, enabled: boolean): Promise<Client | null> {
    this.db.update(clients).set({ enabled }).where(eq(clients.id, id)).run();
    return this.findById(id);
  }
}
