import { eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type { LlaveroDatabase } from '../DatabaseProvider.js';
import { driverSettings, type DriverSetting } from '../schema/index.js';

export interface DriverSettingsRepository {
  findAll(): Promise<DriverSetting[]>;
  setEnabled(name: string, enabled: boolean): Promise<void>;
}

export class DrizzleDriverSettingsRepository implements DriverSettingsRepository {
  constructor(private readonly db: LlaveroDatabase) {}

  async findAll(): Promise<DriverSetting[]> {
    return this.db.select().from(driverSettings).all();
  }

  async setEnabled(name: string, enabled: boolean): Promise<void> {
    const existing = this.db.select().from(driverSettings).where(eq(driverSettings.name, name)).get();
    if (existing) {
      this.db
        .update(driverSettings)
        .set({ enabled, updatedAt: new Date() })
        .where(eq(driverSettings.name, name))
        .run();
    } else {
      this.db
        .insert(driverSettings)
        .values({ id: randomUUID(), name, enabled })
        .run();
    }
  }
}
