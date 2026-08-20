import { eq } from 'drizzle-orm';
import type { LlaveroDatabase } from '../DatabaseProvider.js';
import { services, type Service } from '../schema/index.js';

export interface CreateServiceData {
  id: string;
  name: string;
  slug: string;
  baseUrl: string;
  authDriver: string;
  driverConfig?: Record<string, unknown> | null;
  enabled?: boolean;
}

export type UpdateServiceData = Partial<Omit<CreateServiceData, 'id'>>;

export interface ServiceRepository {
  create(data: CreateServiceData): Promise<Service>;
  findById(id: string): Promise<Service | null>;
  findBySlug(slug: string): Promise<Service | null>;
  findAll(): Promise<Service[]>;
  update(id: string, data: UpdateServiceData): Promise<Service | null>;
}

export class DrizzleServiceRepository implements ServiceRepository {
  constructor(private readonly db: LlaveroDatabase) {}

  async create(data: CreateServiceData): Promise<Service> {
    this.db.insert(services).values(data).run();
    const created = await this.findById(data.id);
    return created as Service;
  }

  async findById(id: string): Promise<Service | null> {
    const row = this.db.select().from(services).where(eq(services.id, id)).get();
    return row ?? null;
  }

  async findBySlug(slug: string): Promise<Service | null> {
    const row = this.db.select().from(services).where(eq(services.slug, slug)).get();
    return row ?? null;
  }

  async findAll(): Promise<Service[]> {
    return this.db.select().from(services).all();
  }

  async update(id: string, data: UpdateServiceData): Promise<Service | null> {
    this.db
      .update(services)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(services.id, id))
      .run();
    return this.findById(id);
  }
}
