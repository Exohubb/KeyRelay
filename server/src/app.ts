/**
 * Builds the Express application: security middleware, parsers, routes and error handling.
 * Kept separate from the server entry point so tests can mount the app without listening.
 */
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { env } from './config/env.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import { healthRouter } from './modules/health/health.routes.js';
import { invitationTokenRouter } from './modules/invitations/invitations.routes.js';
import { createOrganizationsRouter } from './modules/organizations/organization.routes.js';
import { createGatewayRouter } from './modules/gateway/gateway.routes.js';
import type { AppDeps } from './appDeps.js';
import { createRateLimiter } from './shared/rateLimiter.js';
import { errorHandler, notFoundHandler } from './shared/middleware/errorHandler.js';
import { logger } from './shared/logger.js';

export interface AppOptions {
  /** Sign-in and sign-up attempts allowed per IP in 15 minutes. */
  authAttemptLimit?: number;
  /** Requests allowed per IP per minute across the whole API. */
  requestsPerMinute?: number;
  /** Replaces the outbound HTTP client and the rate limiter (used by tests). */
  deps?: Partial<AppDeps>;
}

export function createApp(options: AppOptions = {}): express.Express {
  const app = express();
  const deps: AppDeps = {
    fetchImpl: options.deps?.fetchImpl ?? globalThis.fetch,
    rateLimiter: options.deps?.rateLimiter ?? createRateLimiter(env.REDIS_URL),
  };

  app.disable('x-powered-by');
  app.set('trust proxy', env.NODE_ENV === 'production' ? 1 : false);

  app.use(pinoHttp({ logger, autoLogging: env.NODE_ENV !== 'test' }));
  app.use(helmet());
  // The gateway is authenticated by virtual key and has its own limits and body size, so it is mounted
  // before the browser-oriented middleware (CORS, global limit, 100 KB JSON parser).
  app.use('/gateway/v1', createGatewayRouter(deps));
  app.use(cors({ origin: env.WEB_ORIGIN, credentials: true }));
  app.use(
    rateLimit({
      windowMs: 60_000,
      limit: options.requestsPerMinute ?? 300,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      message: {
        error: { code: 'RATE_LIMITED', message: 'Too many requests. Try again shortly.' },
      },
    }),
  );
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  app.use('/api/v1/health', healthRouter);
  app.use('/api/v1/auth', createAuthRouter({ attemptLimit: options.authAttemptLimit ?? 20 }));
  app.use('/api/v1/orgs', createOrganizationsRouter(deps));
  app.use('/api/v1/invitations', invitationTokenRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
