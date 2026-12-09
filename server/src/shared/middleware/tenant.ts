/**
 * Tenant isolation and permission middleware for routes under /orgs/:orgId.
 * A user who is not an active member gets 404, not 403, so organization ids cannot be probed.
 */
import type { RequestHandler } from 'express';
import { Types } from 'mongoose';
import { MembershipModel } from '../../modules/members/membership.model.js';
import { forbidden, notFound } from '../errors.js';
import { hasPermission, type Permission } from '../permissions.js';
import { getAuth, getTenant } from '../requestContext.js';

export const requireTenant: RequestHandler = async (req, _res, next) => {
  const { userId } = getAuth(req);
  const orgId = req.params.orgId;
  if (typeof orgId !== 'string' || !Types.ObjectId.isValid(orgId)) throw notFound('Organization');

  const membership = await MembershipModel.findOne({
    organizationId: orgId,
    userId,
    status: 'active',
  }).lean();
  if (!membership) throw notFound('Organization');

  req.tenant = {
    organizationId: membership.organizationId,
    membershipId: membership._id,
    role: membership.role,
    departmentId: membership.departmentId ?? null,
  };
  next();
};

export function requirePermission(permission: Permission): RequestHandler {
  return (req, _res, next) => {
    if (!hasPermission(getTenant(req).role, permission)) throw forbidden();
    next();
  };
}
