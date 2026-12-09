/**
 * Infrastructure the application depends on, passed in explicitly so tests can substitute
 * a mock upstream and an in-memory rate limiter.
 */
import type { RateLimiter } from './shared/rateLimiter.js';

export interface AppDeps {
  /** Used for every call to an external provider (gateway forwarding and connection checks). */
  fetchImpl: typeof fetch;
  rateLimiter: RateLimiter;
}
