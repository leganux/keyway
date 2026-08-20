import { and, desc, eq } from 'drizzle-orm';
import type { LlaveroDatabase } from '../DatabaseProvider.js';
import { credentials, type Credential } from '../schema/index.js';

export interface CreateCredentialData {
  id: string;
  serviceId: string;
  name: string;
  version: number;
  ciphertext: string;
  iv: string;
  authTag: string;
}

export interface CredentialRepository {
  create(data: CreateCredentialData): Promise<Credential>;
  findById(id: string): Promise<Credential | null>;
  findByService(serviceId: string): Promise<Credential[]>;
  /** Todas las versiones de una credencial nombrada, más reciente primero. */
  findVersions(serviceId: string, name: string): Promise<Credential[]>;
}

export class DrizzleCredentialRepository implements CredentialRepository {
  constructor(private readonly db: LlaveroDatabase) {}

  async create(data: CreateCredentialData): Promise<Credential> {
    this.db.insert(credentials).values(data).run();
    const created = await this.findById(data.id);
    return created as Credential;
  }

  async findById(id: string): Promise<Credential | null> {
    const row = this.db.select().from(credentials).where(eq(credentials.id, id)).get();
    return row ?? null;
  }

  async findByService(serviceId: string): Promise<Credential[]> {
    return this.db
      .select()
      .from(credentials)
      .where(eq(credentials.serviceId, serviceId))
      .orderBy(desc(credentials.version))
      .all();
  }

  async findVersions(serviceId: string, name: string): Promise<Credential[]> {
    return this.db
      .select()
      .from(credentials)
      .where(and(eq(credentials.serviceId, serviceId), eq(credentials.name, name)))
      .orderBy(desc(credentials.version))
      .all();
  }
}
