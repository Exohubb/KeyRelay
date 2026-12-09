/**
 * Typed accessors for the auth and tenant context set by middleware.
 * They throw instead of returning undefined, so handlers never run without a verified identity.
 */
import type { Request } from 'express';
import type { Types } from 'mongoose';
import type { Role } from './permissions.js';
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

/** Everything a service needs to know about who is acting, and in which organization. */
export interface Actor {
  organizationId: Types.ObjectId;
  userId: Types.ObjectId;
  role: Role;
  departmentId: Types.ObjectId | null;
  ip: string | undefined;
}

export function getActor(req: Request): Actor {
  const tenant = getTenant(req);
  return {
    organizationId: tenant.organizationId,
    userId: getAuth(req).userId,
    role: tenant.role,
    departmentId: tenant.departmentId,
    ip: getClientInfo(req).ip,
  };
}
