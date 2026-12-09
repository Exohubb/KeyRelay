/**
 * Typed accessors for the auth and tenant context set by middleware.
 * They throw instead of returning undefined, so handlers never run without a verified identity.
 */
import type { Request } from 'express';
import { forbidden, unauthenticated } from './errors.js';

export function getAuth(req: Request): NonNullable<Request['auth']> {
  if (!req.auth) throw unauthenticated();
  return req.auth;
}

export function getTenant(req: Request): NonNullable<Request['tenant']> {
  if (!req.tenant) throw forbidden();
  return req.tenant;
}

export function getClientInfo(req: Request): {
  ip: string | undefined;
  userAgent: string | undefined;
} {
  return { ip: req.ip, userAgent: req.get('user-agent') };
}
