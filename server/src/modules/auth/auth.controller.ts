/**
 * HTTP layer for authentication: sets and clears the session cookie and shapes responses.
 */
import type { Request, RequestHandler, Response } from 'express';
import type { Types } from 'mongoose';
import { env } from '../../config/env.js';
import { sendData } from '../../shared/http.js';
import { getAuth, getClientInfo } from '../../shared/requestContext.js';
import type { SignInInput, SignUpInput } from './auth.schemas.js';
import { authenticateUser, getCurrentUser, registerUser, toPublicUser } from './auth.service.js';
import { SESSION_COOKIE_NAME, createSession, destroySession } from './session.service.js';

const cookieOptions = {
  httpOnly: true,
  sameSite: 'lax',
  secure: env.NODE_ENV === 'production',
  path: '/',
} as const;

async function startSession(req: Request, res: Response, userId: Types.ObjectId) {
  const session = await createSession(userId, getClientInfo(req));
  res.cookie(SESSION_COOKIE_NAME, session.token, { ...cookieOptions, expires: session.expiresAt });
  return session.csrfToken;
}

export const signUp: RequestHandler = async (req, res) => {
  const user = await registerUser(req.body as SignUpInput);
  const csrfToken = await startSession(req, res, user._id);
  sendData(res, { user: toPublicUser(user), workspaces: [], csrfToken }, 201);
};

export const signIn: RequestHandler = async (req, res) => {
  const user = await authenticateUser(req.body as SignInInput);
  const csrfToken = await startSession(req, res, user._id);
  const current = await getCurrentUser(user._id);
  sendData(res, { ...current, csrfToken });
};

export const signOut: RequestHandler = async (req, res) => {
  await destroySession(getAuth(req).sessionId);
  res.clearCookie(SESSION_COOKIE_NAME, cookieOptions);
  res.status(204).end();
};

export const me: RequestHandler = async (req, res) => {
  const auth = getAuth(req);
  sendData(res, { ...(await getCurrentUser(auth.userId)), csrfToken: auth.csrfToken });
};
