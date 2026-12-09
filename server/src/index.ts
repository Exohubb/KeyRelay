/**
 * API server entry point.
 * Connects to MongoDB, starts listening and shuts down cleanly on termination signals.
 */
import { createApp } from './app.js';
import { env } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './shared/database.js';
import { logger } from './shared/logger.js';

async function main(): Promise<void> {
  await connectDatabase();
  const server = createApp().listen(env.PORT, () => {
    logger.info({ port: env.PORT }, 'KeyRelay API listening');
  });

  const shutdown = (signal: string) => {
    logger.info({ signal }, 'Shutting down');
    server.close(() => {
      void disconnectDatabase().finally(() => process.exit(0));
    });
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((error: unknown) => {
  logger.fatal({ err: error }, 'Failed to start API');
  process.exit(1);
});
