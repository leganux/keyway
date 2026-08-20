import type { LlaveroDatabase } from '../DatabaseProvider.js';
import { pluginSettings, type PluginSetting } from '../schema/index.js';
import { eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';

export interface PluginSettingsRepository {
  findAll(): Promise<PluginSetting[]>;
  setEnabled(name: string, enabled: boolean): Promise<void>;
}

export class DrizzlePluginSettingsRepository implements PluginSettingsRepository {
  constructor(private readonly db: LlaveroDatabase) {}

  async findAll(): Promise<PluginSetting[]> {
    return this.db.select().from(pluginSettings).all();
  }

  async setEnabled(name: string, enabled: boolean): Promise<void> {
    const existing = this.db
      .select()
      .from(pluginSettings)
      .where(eq(pluginSettings.name, name))
      .get();
    if (existing) {
      this.db
        .update(pluginSettings)
        .set({ enabled, updatedAt: new Date() })
        .where(eq(pluginSettings.name, name))
        .run();
    } else {
      this.db
        .insert(pluginSettings)
        .values({ id: randomUUID(), name, enabled })
        .run();
    }
  }
}
