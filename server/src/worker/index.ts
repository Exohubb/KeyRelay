/**
 * Background worker entry point. Runs the lifecycle cycle on a fixed interval until stopped.
 * Run it as its own process: `npm run dev:worker` (development) or `npm run start:worker`.
 */
import { env } from '../config/env.js';
import { connectDatabase, disconnectDatabase } from '../shared/database.js';
import { logger } from '../shared/logger.js';
import { runWorkerCycle } from './cycle.js';

const INTERVAL_MS = 15_000;

async function main(): Promise<void> {
  await connectDatabase();
  logger.info({ intervalMs: INTERVAL_MS, env: env.NODE_ENV }, 'KeyRelay worker started');

  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await runWorkerCycle({ fetchImpl: globalThis.fetch });
    } catch (error) {
      logger.error({ err: error }, 'Worker cycle failed');
    } finally {
      running = false;
    }
  };

  void tick();
  const timer = setInterval(() => void tick(), INTERVAL_MS);
  const shutdown = (signal: string) => {
    logger.info({ signal }, 'Worker shutting down');
    clearInterval(timer);
    void disconnectDatabase().finally(() => process.exit(0));
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((error: unknown) => {
  logger.fatal({ err: error }, 'Failed to start worker');
  process.exit(1);
});
