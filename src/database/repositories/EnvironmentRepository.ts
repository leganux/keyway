import { and, eq } from 'drizzle-orm';
import type { LlaveroDatabase } from '../DatabaseProvider.js';
import { environments, type Environment } from '../schema/index.js';

export interface CreateEnvironmentData {
  id: string;
  serviceId: string;
  name: string;
  credentialId?: string | null;
}

export interface EnvironmentRepository {
  create(data: CreateEnvironmentData): Promise<Environment>;
  findById(id: string): Promise<Environment | null>;
  findByServiceAndName(serviceId: string, name: string): Promise<Environment | null>;
  findByService(serviceId: string): Promise<Environment[]>;
  setCredential(id: string, credentialId: string | null): Promise<Environment | null>;
}

export class DrizzleEnvironmentRepository implements EnvironmentRepository {
  constructor(private readonly db: LlaveroDatabase) {}

  async create(data: CreateEnvironmentData): Promise<Environment> {
    this.db.insert(environments).values(data).run();
    const created = await this.findById(data.id);
    return created as Environment;
  }

  async findById(id: string): Promise<Environment | null> {
    const row = this.db.select().from(environments).where(eq(environments.id, id)).get();
    return row ?? null;
  }

  async findByServiceAndName(serviceId: string, name: string): Promise<Environment | null> {
    const row = this.db
      .select()
      .from(environments)
      .where(and(eq(environments.serviceId, serviceId), eq(environments.name, name)))
      .get();
    return row ?? null;
  }

  async findByService(serviceId: string): Promise<Environment[]> {
    return this.db.select().from(environments).where(eq(environments.serviceId, serviceId)).all();
  }

  async setCredential(id: string, credentialId: string | null): Promise<Environment | null> {
    this.db.update(environments).set({ credentialId }).where(eq(environments.id, id)).run();
    return this.findById(id);
  }
}
