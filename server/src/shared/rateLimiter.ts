/**
 * Fixed-window rate limiting used by the gateway and credential reveals.
 *
 * Redis is used when configured so limits are shared between server instances and survive restarts.
 * Without Redis an in-memory limiter is used, which is fine for one process and for tests.
 */
import { Redis } from 'ioredis';
import { logger } from './logger.js';

export interface RateLimitResult {
  /** True when this call is within the limit. */
  allowed: boolean;
  count: number;
  /** Seconds until the current window ends. */
  retryAfterSeconds: number;
}

export interface RateLimiter {
  /** Counts one event against `key` and reports whether it is within `limit` for the window. */
  hit(key: string, limit: number, windowSeconds: number): Promise<RateLimitResult>;
  close(): Promise<void>;
}

const windowState = (windowSeconds: number, nowMs = Date.now()) => {
  const windowMs = windowSeconds * 1000;
  const bucket = Math.floor(nowMs / windowMs);
  return {
    bucket,
    retryAfterSeconds: Math.max(1, Math.ceil(((bucket + 1) * windowMs - nowMs) / 1000)),
  };
};

export class MemoryRateLimiter implements RateLimiter {
  private readonly counters = new Map<string, { count: number; expiresAt: number }>();

  async hit(key: string, limit: number, windowSeconds: number): Promise<RateLimitResult> {
    const now = Date.now();
    const { bucket, retryAfterSeconds } = windowState(windowSeconds, now);
    const counterKey = `${key}:${bucket}`;

    const current = this.counters.get(counterKey);
    const count = (current && current.expiresAt > now ? current.count : 0) + 1;
    this.counters.set(counterKey, { count, expiresAt: now + (windowSeconds + 1) * 1000 });
    this.evictExpired(now);

    return { allowed: count <= limit, count, retryAfterSeconds };
  }

  private evictExpired(now: number) {
    if (this.counters.size < 5000) return;
    for (const [key, value] of this.counters) if (value.expiresAt <= now) this.counters.delete(key);
  }

  async close(): Promise<void> {
    this.counters.clear();
  }
}

export class RedisRateLimiter implements RateLimiter {
  private readonly redis: Redis;

  constructor(url: string) {
    // Fail fast instead of queueing commands while Redis is down: the caller decides what to do.
    this.redis = new Redis(url, {
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      lazyConnect: false,
    });
    this.redis.on('error', (error) => logger.warn({ err: error.message }, 'Redis error'));
  }

  /** Commands sent before the connection finishes would fail, so wait briefly, then give up. */
  private async ensureReady(timeoutMs = 1500): Promise<void> {
    if (this.redis.status === 'ready') return;
    await new Promise<void>((resolve, reject) => {
      const onReady = () => {
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(() => {
        this.redis.off('ready', onReady);
        reject(new Error('Redis is not ready'));
      }, timeoutMs);
      this.redis.once('ready', onReady);
    });
  }

  async hit(key: string, limit: number, windowSeconds: number): Promise<RateLimitResult> {
    await this.ensureReady();
    const { bucket, retryAfterSeconds } = windowState(windowSeconds);
    const redisKey = `kr:rl:${key}:${bucket}`;
    const results = await this.redis
      .multi()
      .incr(redisKey)
      .expire(redisKey, windowSeconds + 1)
      .exec();
    const count = Number(results?.[0]?.[1]);
    if (!Number.isFinite(count)) throw new Error('Redis rate limit command failed');
    return { allowed: count <= limit, count, retryAfterSeconds };
  }

  async close(): Promise<void> {
    this.redis.disconnect();
  }
}

export function createRateLimiter(redisUrl: string | undefined): RateLimiter {
  if (redisUrl) return new RedisRateLimiter(redisUrl);
  logger.warn('REDIS_URL is not set: using in-memory rate limits (single process only)');
  return new MemoryRateLimiter();
}
