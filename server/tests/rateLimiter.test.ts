/**
 * Tests the rate limiters. The Redis limiter runs against a real Redis-compatible server
 * (started by docker-compose locally and as a service in CI).
 */
import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import {
  MemoryRateLimiter,
  RedisRateLimiter,
  type RateLimiter,
} from '../src/shared/rateLimiter.js';

const redisUrl = process.env.REDIS_URL ?? 'redis://127.0.0.1:6379';
const limiters: RateLimiter[] = [];
afterAll(async () => {
  await Promise.all(limiters.map((limiter) => limiter.close()));
});

function behavesLikeALimiter(name: string, create: () => RateLimiter) {
  describe(name, () => {
    it('allows up to the limit then blocks, with a retry hint', async () => {
      const limiter = create();
      limiters.push(limiter);
      const key = `test:${randomUUID()}`;
      const results = [];
      for (let i = 0; i < 4; i += 1) results.push(await limiter.hit(key, 3, 60));
      expect(results.map((r) => r.allowed)).toEqual([true, true, true, false]);
      expect(results[3]?.count).toBe(4);
      expect(results[3]?.retryAfterSeconds).toBeGreaterThanOrEqual(1);
      expect(results[3]?.retryAfterSeconds).toBeLessThanOrEqual(60);
    });

    it('keeps separate counters per key', async () => {
      const limiter = create();
      limiters.push(limiter);
      const a = `test:${randomUUID()}`;
      const b = `test:${randomUUID()}`;
      await limiter.hit(a, 1, 60);
      expect((await limiter.hit(a, 1, 60)).allowed).toBe(false);
      expect((await limiter.hit(b, 1, 60)).allowed).toBe(true);
    });

    it('counts concurrent hits exactly', async () => {
      const limiter = create();
      limiters.push(limiter);
      const key = `test:${randomUUID()}`;
      const results = await Promise.all(Array.from({ length: 20 }, () => limiter.hit(key, 5, 60)));
      expect(results.filter((r) => r.allowed)).toHaveLength(5);
    });
  });
}

behavesLikeALimiter('MemoryRateLimiter', () => new MemoryRateLimiter());
behavesLikeALimiter('RedisRateLimiter', () => new RedisRateLimiter(redisUrl));

describe('RedisRateLimiter failures', () => {
  it('rejects instead of hanging when Redis is unreachable, so callers can fail closed', async () => {
    const limiter = new RedisRateLimiter('redis://127.0.0.1:1');
    limiters.push(limiter);
    await expect(limiter.hit('x', 1, 60)).rejects.toThrow();
  });
});
