/**
 * Session lifecycle: create, look up, and destroy.
 * The browser holds a random token in an HttpOnly cookie. The database holds its hash.
 */
import type { Types } from 'mongoose';
import { env } from '../../config/env.js';
import { generateToken, sha256Hex } from '../../shared/crypto/tokens.js';
import { SessionModel } from './session.model.js';

export const SESSION_COOKIE_NAME = 'kr_session';

export async function createSession(
  userId: Types.ObjectId,
  client: { ip?: string | undefined; userAgent?: string | undefined },
) {
  const token = generateToken();
  const csrfToken = generateToken(24);
  const expiresAt = new Date(Date.now() + env.SESSION_TTL_HOURS * 60 * 60 * 1000);
  await SessionModel.create({
    userId,
    tokenHash: sha256Hex(token),
    csrfToken,
    expiresAt,
    ip: client.ip,
    userAgent: client.userAgent?.slice(0, 300),
  });
  return { token, csrfToken, expiresAt };
}

export function findActiveSession(token: string) {
  return SessionModel.findOne({
    tokenHash: sha256Hex(token),
    expiresAt: { $gt: new Date() },
  }).lean();
}

export function destroySession(sessionId: Types.ObjectId) {
  return SessionModel.deleteOne({ _id: sessionId });
}

export function destroyAllSessionsForUser(userId: Types.ObjectId) {
  return SessionModel.deleteMany({ userId });
}
