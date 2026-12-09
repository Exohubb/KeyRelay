/**
 * Password hashing with argon2id.
 * Verification against a missing user still performs a hash comparison, so response time
 * does not reveal whether an email address is registered.
 */
import argon2 from 'argon2';

export const hashPassword = (password: string): Promise<string> =>
  argon2.hash(password, { type: argon2.argon2id });

const placeholderHash = hashPassword('placeholder-password-for-timing-only');

export async function verifyPassword(hash: string | undefined, password: string): Promise<boolean> {
  if (!hash) {
    await argon2.verify(await placeholderHash, password).catch(() => false);
    return false;
  }
  return argon2.verify(hash, password).catch(() => false);
}
