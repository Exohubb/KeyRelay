/**
 * Authentication middleware.
 * Resolves the session cookie to a user, and for state-changing methods requires a matching
 * CSRF token header. Expired or unknown sessions are rejected with 401.
 */
import type { RequestHandler } from 'express';
import { safeEqual } from '../../shared/crypto/tokens.js';
import { forbidden, unauthenticated } from '../../shared/errors.js';
import { UserModel } from '../users/user.model.js';
import { SESSION_COOKIE_NAME, findActiveSession } from './session.service.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
export const CSRF_HEADER = 'x-csrf-token';

export const requireAuth: RequestHandler = async (req, _res, next) => {
  const token: unknown = req.cookies?.[SESSION_COOKIE_NAME];
  if (typeof token !== 'string' || token.length === 0) throw unauthenticated();

  const session = await findActiveSession(token);
  if (!session) throw unauthenticated('Your session has expired. Sign in again.');

  if (!SAFE_METHODS.has(req.method)) {
    const submitted = req.get(CSRF_HEADER);
    if (!submitted || !safeEqual(submitted, session.csrfToken)) {
      throw forbidden('Security check failed. Reload the page and try again.');
    }
  }

  const userExists = await UserModel.exists({ _id: session.userId });
  if (!userExists) throw unauthenticated();

  req.auth = { userId: session.userId, sessionId: session._id, csrfToken: session.csrfToken };
  next();
};
