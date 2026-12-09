/**
 * Helpers for random tokens and their storage form.
 * Tokens given to users (sessions, invitations) are random and high entropy, so only a
 * SHA-256 hash is stored. A database leak then does not reveal usable tokens.
 */
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export function generateToken(byteLength = 32): string {
  return randomBytes(byteLength).toString('base64url');
}

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

/** Constant-time string comparison for secrets such as CSRF tokens. */
export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
