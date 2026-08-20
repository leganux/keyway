import { eq } from 'drizzle-orm';
import type { LlaveroDatabase } from '../DatabaseProvider.js';
import { apiTokens, type ApiToken } from '../schema/index.js';

export interface CreateApiTokenData {
  id: string;
  clientId: string;
  name?: string | null;
  prefix: string;
  hash: string;
  expiresAt?: Date | null;
  enabled?: boolean;
}

export interface TokenRepository {
  create(data: CreateApiTokenData): Promise<ApiToken>;
  findById(id: string): Promise<ApiToken | null>;
  findByHash(hash: string): Promise<ApiToken | null>;
  findByClient(clientId: string): Promise<ApiToken[]>;
  setEnabled(id: string, enabled: boolean): Promise<ApiToken | null>;
  touch(id: string): Promise<void>;
}

export class DrizzleTokenRepository implements TokenRepository {
  constructor(private readonly db: LlaveroDatabase) {}

  async create(data: CreateApiTokenData): Promise<ApiToken> {
    this.db.insert(apiTokens).values(data).run();
    const created = await this.findById(data.id);
    return created as ApiToken;
  }

  async findById(id: string): Promise<ApiToken | null> {
    const row = this.db.select().from(apiTokens).where(eq(apiTokens.id, id)).get();
    return row ?? null;
  }

  async findByHash(hash: string): Promise<ApiToken | null> {
    const row = this.db.select().from(apiTokens).where(eq(apiTokens.hash, hash)).get();
    return row ?? null;
  }

  async findByClient(clientId: string): Promise<ApiToken[]> {
    return this.db.select().from(apiTokens).where(eq(apiTokens.clientId, clientId)).all();
  }

  async setEnabled(id: string, enabled: boolean): Promise<ApiToken | null> {
    this.db.update(apiTokens).set({ enabled }).where(eq(apiTokens.id, id)).run();
    return this.findById(id);
  }

  async touch(id: string): Promise<void> {
    this.db.update(apiTokens).set({ lastUsedAt: new Date() }).where(eq(apiTokens.id, id)).run();
  }
}
