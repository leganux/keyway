import Database from 'better-sqlite3';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as schema from './schema/index.js';

export type LlaveroDatabase = BetterSQLite3Database<typeof schema>;

/**
 * Proveedor de base de datos.
 *
 * Encapsula la conexión y las migraciones. El resto de la aplicación
 * no accede a better-sqlite3 directamente, solo a través de repositories.
 */
export class DatabaseProvider {
  private sqlite: Database.Database | null = null;
  private db: LlaveroDatabase | null = null;

  constructor(private readonly databasePath: string) {}

  connect(): void {
    if (this.databasePath !== ':memory:') {
      mkdirSync(dirname(this.databasePath), { recursive: true });
    }

    this.sqlite = new Database(this.databasePath);
    if (this.databasePath !== ':memory:') {
      this.sqlite.pragma('journal_mode = WAL');
    }
    this.sqlite.pragma('foreign_keys = ON');

    this.db = drizzle(this.sqlite, { schema });
    migrate(this.db, { migrationsFolder: DatabaseProvider.migrationsFolder() });
  }

  /** Las migraciones viven junto al código (dist/ en producción, src/ en dev). */
  private static migrationsFolder(): string {
    return fileURLToPath(new URL('./migrations/', import.meta.url));
  }

  getDb(): LlaveroDatabase {
    if (!this.db) {
      throw new Error('Database is not connected');
    }
    return this.db;
  }

  healthCheck(): boolean {
    try {
      this.sqlite?.prepare('SELECT 1').get();
      return true;
    } catch {
      return false;
    }
  }

  close(): void {
    this.sqlite?.close();
    this.sqlite = null;
    this.db = null;
  }
}
