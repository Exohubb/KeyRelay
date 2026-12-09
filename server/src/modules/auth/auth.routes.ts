/**
 * Authentication routes. Sign-up and sign-in have a stricter rate limit to slow
 * password guessing and account enumeration.
 */
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { validateRequest } from '../../shared/middleware/validateRequest.js';
import { me, signIn, signOut, signUp } from './auth.controller.js';
import { signInSchema, signUpSchema } from './auth.schemas.js';
import { requireAuth } from './requireAuth.js';

export function createAuthRouter(options: { attemptLimit: number }): Router {
  const router = Router();
  const attemptLimiter = rateLimit({
    windowMs: 15 * 60_000,
    limit: options.attemptLimit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: {
      error: { code: 'RATE_LIMITED', message: 'Too many attempts. Try again in a few minutes.' },
    },
  });

  router.post('/signup', attemptLimiter, validateRequest({ body: signUpSchema }), signUp);
  router.post('/login', attemptLimiter, validateRequest({ body: signInSchema }), signIn);
  router.post('/logout', requireAuth, signOut);
  router.get('/me', requireAuth, me);
  return router;
}
