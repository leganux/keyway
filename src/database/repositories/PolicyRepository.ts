import { and, eq } from 'drizzle-orm';
import type { LlaveroDatabase } from '../DatabaseProvider.js';
import { policies, type Policy } from '../schema/index.js';

export interface UpsertPolicyData {
  id: string;
  clientId: string;
  serviceId: string;
  environments: string[];
  methods: string[];
  paths: string[];
}

export interface PolicyRepository {
  create(data: UpsertPolicyData): Promise<Policy>;
  update(id: string, data: Omit<UpsertPolicyData, 'id'>): Promise<Policy | null>;
  findById(id: string): Promise<Policy | null>;
  findByClientAndService(clientId: string, serviceId: string): Promise<Policy | null>;
  findByClient(clientId: string): Promise<Policy[]>;
  findAll(): Promise<Policy[]>;
}

export class DrizzlePolicyRepository implements PolicyRepository {
  constructor(private readonly db: LlaveroDatabase) {}

  async create(data: UpsertPolicyData): Promise<Policy> {
    this.db.insert(policies).values(data).run();
    const created = await this.findById(data.id);
    return created as Policy;
  }

  async update(id: string, data: Omit<UpsertPolicyData, 'id'>): Promise<Policy | null> {
    this.db
      .update(policies)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(policies.id, id))
      .run();
    return this.findById(id);
  }

  async findById(id: string): Promise<Policy | null> {
    const row = this.db.select().from(policies).where(eq(policies.id, id)).get();
    return row ?? null;
  }

  async findByClientAndService(clientId: string, serviceId: string): Promise<Policy | null> {
    const row = this.db
      .select()
      .from(policies)
      .where(and(eq(policies.clientId, clientId), eq(policies.serviceId, serviceId)))
      .get();
    return row ?? null;
  }

  async findByClient(clientId: string): Promise<Policy[]> {
    return this.db.select().from(policies).where(eq(policies.clientId, clientId)).all();
  }

  async findAll(): Promise<Policy[]> {
    return this.db.select().from(policies).all();
  }
}
