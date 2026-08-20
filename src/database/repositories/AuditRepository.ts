import { desc } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type { LlaveroDatabase } from '../DatabaseProvider.js';
import { auditLogs, type AuditLog } from '../schema/index.js';

export interface AuditEntry {
  clientId?: string | null;
  clientName?: string | null;
  serviceSlug?: string | null;
  environment?: string | null;
  method: string;
  path: string;
  statusCode?: number | null;
  latencyMs?: number | null;
  credentialVersion?: number | null;
  error?: string | null;
}

export interface AuditRepository {
  insert(entry: AuditEntry & { id: string }): Promise<void>;
  findRecent(limit: number): Promise<AuditLog[]>;
}

export class DrizzleAuditRepository implements AuditRepository {
  constructor(private readonly db: LlaveroDatabase) {}

  async insert(entry: AuditEntry & { id: string }): Promise<void> {
    this.db
      .insert(auditLogs)
      .values({
        id: entry.id,
        clientId: entry.clientId ?? null,
        clientName: entry.clientName ?? null,
        serviceSlug: entry.serviceSlug ?? null,
        environment: entry.environment ?? null,
        method: entry.method,
        path: entry.path,
        statusCode: entry.statusCode ?? null,
        latencyMs: entry.latencyMs ?? null,
        credentialVersion: entry.credentialVersion ?? null,
        error: entry.error ?? null,
      })
      .run();
  }

  async findRecent(limit: number): Promise<AuditLog[]> {
    return this.db
      .select()
      .from(auditLogs)
      .orderBy(desc(auditLogs.timestamp))
      .limit(limit)
      .all();
  }
}

export function newAuditId(): string {
  return randomUUID();
}
