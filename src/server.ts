import { buildApp } from './app.js';
import { createContainer } from './bootstrap.js';

const container = await createContainer();
const app = buildApp(container);

const shutdown = async (signal: string): Promise<void> => {
  container.logger.info({ signal }, 'shutting down');
  await app.close();
  container.db.close();
  process.exit(0);
};

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

try {
  await app.listen({ port: container.config.port, host: container.config.host });
} catch (error) {
  container.logger.error(error, 'failed to start server');
  process.exit(1);
}
