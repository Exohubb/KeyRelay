/**
 * Validates and exposes environment configuration.
 * The process refuses to start with missing or malformed values, so configuration
 * mistakes surface at boot instead of during a request.
 */
import { z } from 'zod';

const base64Key32Bytes = z.string().refine((value) => Buffer.from(value, 'base64').length === 32, {
  message: 'must be a base64-encoded 32 byte key (generate with: openssl rand -base64 32)',
});

const environmentSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  MONGODB_URI: z.string().startsWith('mongodb', 'must be a MongoDB connection string'),
  REDIS_URL: z.string().startsWith('redis', 'must be a Redis connection string').optional(),
  WEB_ORIGIN: z.url(),
  /** Public base URL of this API, shown to employees as the gateway address. */
  PUBLIC_API_URL: z.url().default('http://localhost:4000'),
  ENCRYPTION_KEY: base64Key32Bytes,
  SESSION_TTL_HOURS: z.coerce
    .number()
    .int()
    .min(1)
    .default(24 * 7),
});

export type Environment = z.infer<typeof environmentSchema>;

export function parseEnvironment(source: NodeJS.ProcessEnv): Environment {
  const result = environmentSchema.safeParse(source);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `  ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${problems}`);
  }
  return result.data;
}

export const env = parseEnvironment(process.env);
