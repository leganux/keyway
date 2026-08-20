import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

/**
 * Schema inicial de Llavero.
 *
 * Decisiones:
 * - IDs como texto (uuid generado en la app) para portabilidad entre motores.
 * - Timestamps como integer ms (timestamp_ms) → Date en JS.
 * - JSON en columnas text (mode: 'json') para listas/configs simples.
 * - Sin SQL específico de SQLite: todo pasa por Drizzle.
 */

export const services = sqliteTable('services', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  baseUrl: text('base_url').notNull(),
  authDriver: text('auth_driver').notNull(),
  driverConfig: text('driver_config', { mode: 'json' }).$type<Record<string, unknown>>(),
  enabled: integer('enabled', { mode: 'boolean' }).notNull().default(true),
  createdAt: integer('created_at', { mode: 'timestamp_ms' })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const credentials = sqliteTable(
  'credentials',
  {
    id: text('id').primaryKey(),
    serviceId: text('service_id')
      .notNull()
      .references(() => services.id),
    name: text('name').notNull(),
    version: integer('version').notNull().default(1),
    ciphertext: text('ciphertext').notNull(),
    iv: text('iv').notNull(),
    authTag: text('auth_tag').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [uniqueIndex('credentials_service_name_version').on(t.serviceId, t.name, t.version)],
);

export const environments = sqliteTable(
  'environments',
  {
    id: text('id').primaryKey(),
    serviceId: text('service_id')
      .notNull()
      .references(() => services.id),
    name: text('name').notNull(),
    credentialId: text('credential_id').references(() => credentials.id),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [uniqueIndex('environments_service_name').on(t.serviceId, t.name)],
);

export const aliases = sqliteTable('aliases', {
  id: text('id').primaryKey(),
  name: text('name').notNull().unique(),
  serviceId: text('service_id')
    .notNull()
    .references(() => services.id),
  environmentId: text('environment_id')
    .notNull()
    .references(() => environments.id),
  createdAt: integer('created_at', { mode: 'timestamp_ms' })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const clients = sqliteTable('clients', {
  id: text('id').primaryKey(),
  name: text('name').notNull().unique(),
  description: text('description'),
  /** Clients admins pueden entrar al control plane (dashboard/Admin API) con su token llv_*. */
  isAdmin: integer('is_admin', { mode: 'boolean' }).notNull().default(false),
  enabled: integer('enabled', { mode: 'boolean' }).notNull().default(true),
  createdAt: integer('created_at', { mode: 'timestamp_ms' })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const apiTokens = sqliteTable(
  'api_tokens',
  {
    id: text('id').primaryKey(),
    clientId: text('client_id')
      .notNull()
      .references(() => clients.id),
    name: text('name'),
    /** Prefijo visible del token (ej. "llv_dev_ab12") para identificarlo en UI/logs. */
    prefix: text('prefix').notNull(),
    /** SHA-256 del token completo. El token plano nunca se almacena. */
    hash: text('hash').notNull().unique(),
    enabled: integer('enabled', { mode: 'boolean' }).notNull().default(true),
    expiresAt: integer('expires_at', { mode: 'timestamp_ms' }),
    lastUsedAt: integer('last_used_at', { mode: 'timestamp_ms' }),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [index('api_tokens_client_idx').on(t.clientId)],
);

export const policies = sqliteTable(
  'policies',
  {
    id: text('id').primaryKey(),
    clientId: text('client_id')
      .notNull()
      .references(() => clients.id),
    serviceId: text('service_id')
      .notNull()
      .references(() => services.id),
    environments: text('environments', { mode: 'json' }).$type<string[]>().notNull(),
    methods: text('methods', { mode: 'json' }).$type<string[]>().notNull(),
    paths: text('paths', { mode: 'json' }).$type<string[]>().notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [uniqueIndex('policies_client_service').on(t.clientId, t.serviceId)],
);

export const auditLogs = sqliteTable(
  'audit_logs',
  {
    id: text('id').primaryKey(),
    timestamp: integer('timestamp', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date()),
    clientId: text('client_id'),
    clientName: text('client_name'),
    serviceSlug: text('service_slug'),
    environment: text('environment'),
    method: text('method'),
    path: text('path'),
    statusCode: integer('status_code'),
    latencyMs: integer('latency_ms'),
    credentialVersion: integer('credential_version'),
    error: text('error'),
  },
  (t) => [index('audit_logs_timestamp_idx').on(t.timestamp)],
);

export const pluginSettings = sqliteTable('plugin_settings', {
  id: text('id').primaryKey(),
  name: text('name').notNull().unique(),
  enabled: integer('enabled', { mode: 'boolean' }).notNull().default(true),
  config: text('config', { mode: 'json' }).$type<Record<string, unknown>>(),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const driverSettings = sqliteTable('driver_settings', {
  id: text('id').primaryKey(),
  name: text('name').notNull().unique(),
  enabled: integer('enabled', { mode: 'boolean' }).notNull().default(true),
  config: text('config', { mode: 'json' }).$type<Record<string, unknown>>(),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
    .notNull()
    .$defaultFn(() => new Date()),
});

export type Service = typeof services.$inferSelect;
export type Credential = typeof credentials.$inferSelect;
export type Environment = typeof environments.$inferSelect;
export type Alias = typeof aliases.$inferSelect;
export type Client = typeof clients.$inferSelect;
export type ApiToken = typeof apiTokens.$inferSelect;
export type Policy = typeof policies.$inferSelect;
export type AuditLog = typeof auditLogs.$inferSelect;
export type PluginSetting = typeof pluginSettings.$inferSelect;
export type DriverSetting = typeof driverSettings.$inferSelect;
