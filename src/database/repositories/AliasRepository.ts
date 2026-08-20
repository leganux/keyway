import { eq } from 'drizzle-orm';
import type { LlaveroDatabase } from '../DatabaseProvider.js';
import { aliases, type Alias } from '../schema/index.js';

export interface CreateAliasData {
  id: string;
  name: string;
  serviceId: string;
  environmentId: string;
}

export interface AliasRepository {
  create(data: CreateAliasData): Promise<Alias>;
  findByName(name: string): Promise<Alias | null>;
  findAll(): Promise<Alias[]>;
  updateTarget(id: string, serviceId: string, environmentId: string): Promise<Alias | null>;
}

export class DrizzleAliasRepository implements AliasRepository {
  constructor(private readonly db: LlaveroDatabase) {}

  async create(data: CreateAliasData): Promise<Alias> {
    this.db.insert(aliases).values(data).run();
    const created = await this.findByName(data.name);
    return created as Alias;
  }

  async findByName(name: string): Promise<Alias | null> {
    const row = this.db.select().from(aliases).where(eq(aliases.name, name)).get();
    return row ?? null;
  }

  async findAll(): Promise<Alias[]> {
    return this.db.select().from(aliases).all();
  }

  async updateTarget(id: string, serviceId: string, environmentId: string): Promise<Alias | null> {
    this.db
      .update(aliases)
      .set({ serviceId, environmentId, updatedAt: new Date() })
      .where(eq(aliases.id, id))
      .run();
    const row = this.db.select().from(aliases).where(eq(aliases.id, id)).get();
    return row ?? null;
  }
}
