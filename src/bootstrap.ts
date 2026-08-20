import type { Logger } from 'pino';
import { ApiKeyAuthDriver } from './auth-drivers/ApiKeyAuthDriver.js';
import { AuthDriverRegistry } from './auth-drivers/AuthDriverRegistry.js';
import { AwsSigV4AuthDriver } from './auth-drivers/AwsSigV4AuthDriver.js';
import { BasicAuthDriver } from './auth-drivers/BasicAuthDriver.js';
import { BearerAuthDriver } from './auth-drivers/BearerAuthDriver.js';
import { CookieAuthDriver } from './auth-drivers/CookieAuthDriver.js';
import { OAuth2AuthDriver } from './auth-drivers/OAuth2AuthDriver.js';
import { ClientManager } from './clients/ClientManager.js';
import { TokenManager } from './clients/TokenManager.js';
import { ConfigService } from './config/ConfigService.js';
import { createLogger } from './core/logger.js';
import { CredentialManager } from './credentials/CredentialManager.js';
import { AesGcmEncryptionProvider } from './credentials/encryption/AesGcmEncryptionProvider.js';
import type { EncryptionProvider } from './credentials/encryption/EncryptionProvider.js';
import { DatabaseProvider } from './database/DatabaseProvider.js';
import { DrizzleAliasRepository } from './database/repositories/AliasRepository.js';
import { DrizzleAuditRepository, type AuditRepository } from './database/repositories/AuditRepository.js';
import { DrizzleClientRepository } from './database/repositories/ClientRepository.js';
import { DrizzleCredentialRepository } from './database/repositories/CredentialRepository.js';
import { DrizzleEnvironmentRepository } from './database/repositories/EnvironmentRepository.js';
import { DrizzleDriverSettingsRepository, type DriverSettingsRepository } from './database/repositories/DriverSettingsRepository.js';
import { DrizzlePluginSettingsRepository, type PluginSettingsRepository } from './database/repositories/PluginSettingsRepository.js';
import { DrizzlePolicyRepository } from './database/repositories/PolicyRepository.js';
import { DrizzleServiceRepository } from './database/repositories/ServiceRepository.js';
import { DrizzleTokenRepository } from './database/repositories/TokenRepository.js';
import { PolicyEngine } from './policies/PolicyEngine.js';
import { PluginManager } from './plugins/PluginManager.js';
import { RateLimitPlugin } from './plugins/RateLimitPlugin.js';
import { AuditService } from './audit/AuditService.js';
import { HeaderSanitizer } from './gateway/HeaderSanitizer.js';
import { HttpGateway } from './gateway/HttpGateway.js';
import { RouteResolver } from './gateway/RouteResolver.js';
import { UndiciUpstreamClient } from './gateway/UndiciUpstreamClient.js';
import type { UpstreamClient } from './gateway/UpstreamClient.js';
import { WebSocketGateway } from './gateway/WebSocketGateway.js';
import { AliasManager } from './services/AliasManager.js';
import { EnvironmentManager } from './services/EnvironmentManager.js';
import { ServiceManager } from './services/ServiceManager.js';

/**
 * Contenedor de dependencias de la aplicación.
 * Creación manual y explícita: sin framework de DI.
 */
export interface AppContainer {
  config: ConfigService;
  logger: Logger;
  db: DatabaseProvider;
  encryption: EncryptionProvider;
  serviceManager: ServiceManager;
  environmentManager: EnvironmentManager;
  credentialManager: CredentialManager;
  aliasManager: AliasManager;
  clientManager: ClientManager;
  tokenManager: TokenManager;
  policyEngine: PolicyEngine;
  driverRegistry: AuthDriverRegistry;
  driverSettingsRepository: DriverSettingsRepository;
  upstreamClient: UpstreamClient;
  auditService: AuditService;
  auditRepository: AuditRepository;
  pluginManager: PluginManager;
  pluginSettingsRepository: PluginSettingsRepository;
  httpGateway: HttpGateway;
  webSocketGateway: WebSocketGateway;
}

export interface CreateContainerOptions {
  /** Permite inyectar variables de entorno en tests. */
  env?: NodeJS.ProcessEnv;
}

export async function createContainer(options: CreateContainerOptions = {}): Promise<AppContainer> {
  const config = new ConfigService(options.env);
  const logger = createLogger(config.logLevel, config.nodeEnv === 'development');

  if (config.masterKeyEphemeral) {
    logger.warn(
      'LLAVERO_MASTER_KEY not set: using an ephemeral key. Encrypted data will NOT survive restarts.',
    );
  }

  const db = new DatabaseProvider(config.databaseUrl);
  db.connect();

  const encryption = new AesGcmEncryptionProvider(config.masterKey);

  const serviceRepository = new DrizzleServiceRepository(db.getDb());
  const environmentRepository = new DrizzleEnvironmentRepository(db.getDb());
  const credentialRepository = new DrizzleCredentialRepository(db.getDb());
  const aliasRepository = new DrizzleAliasRepository(db.getDb());
  const clientRepository = new DrizzleClientRepository(db.getDb());
  const tokenRepository = new DrizzleTokenRepository(db.getDb());
  const policyRepository = new DrizzlePolicyRepository(db.getDb());

  const serviceManager = new ServiceManager(serviceRepository);
  const environmentManager = new EnvironmentManager(
    environmentRepository,
    credentialRepository,
    serviceManager,
  );
  const credentialManager = new CredentialManager(
    credentialRepository,
    encryption,
    serviceManager,
  );
  const aliasManager = new AliasManager(aliasRepository, serviceManager, environmentManager);
  const clientManager = new ClientManager(clientRepository);
  const tokenManager = new TokenManager(tokenRepository, clientManager);
  const policyEngine = new PolicyEngine(policyRepository, clientManager, serviceManager);

  const driverRegistry = new AuthDriverRegistry();
  driverRegistry.register(new BearerAuthDriver());
  driverRegistry.register(new ApiKeyAuthDriver());
  driverRegistry.register(new BasicAuthDriver());
  driverRegistry.register(new CookieAuthDriver());
  driverRegistry.register(new OAuth2AuthDriver());
  driverRegistry.register(new AwsSigV4AuthDriver());

  // Los estados enabled/disabled persisten en driver_settings (tabla).
  const driverSettingsRepository = new DrizzleDriverSettingsRepository(db.getDb());
  const driverSettings = await driverSettingsRepository.findAll();
  for (const setting of driverSettings) {
    if (!setting.enabled && driverRegistry.has(setting.name)) {
      driverRegistry.disable(setting.name);
    }
  }

  // Plugins: registro + carga de enabled/config desde plugin_settings
  const pluginSettingsRepository = new DrizzlePluginSettingsRepository(db.getDb());
  const pluginManager = new PluginManager(logger);
  const pluginSettings = await pluginSettingsRepository.findAll();
  const settingsByName = new Map(pluginSettings.map((s) => [s.name, s]));
  const rateLimitPlugin = new RateLimitPlugin();
  if (settingsByName.get(rateLimitPlugin.name)?.enabled === false) {
    rateLimitPlugin.enabled = false;
  }
  await pluginManager.register(
    rateLimitPlugin,
    settingsByName.get(rateLimitPlugin.name)?.config ?? {},
  );

  // Data plane
  const auditRepository = new DrizzleAuditRepository(db.getDb());
  const auditService = new AuditService(auditRepository, logger);
  const routeResolver = new RouteResolver(aliasManager, serviceManager, environmentManager);
  const upstreamClient = new UndiciUpstreamClient();
  const httpGateway = new HttpGateway(
    tokenManager,
    routeResolver,
    policyEngine,
    credentialManager,
    driverRegistry,
    new HeaderSanitizer(),
    upstreamClient,
    auditService,
    pluginManager,
  );
  const webSocketGateway = new WebSocketGateway(
    tokenManager,
    routeResolver,
    policyEngine,
    credentialManager,
    driverRegistry,
    new HeaderSanitizer(),
    auditService,
    pluginManager,
  );

  logger.info({ databaseUrl: config.databaseUrl, nodeEnv: config.nodeEnv }, 'container ready');

  return {
    config,
    logger,
    db,
    encryption,
    serviceManager,
    environmentManager,
    credentialManager,
    aliasManager,
    clientManager,
    tokenManager,
    policyEngine,
    driverRegistry,
    driverSettingsRepository,
    upstreamClient,
    auditService,
    auditRepository,
    pluginManager,
    pluginSettingsRepository,
    httpGateway,
    webSocketGateway,
  };
}
